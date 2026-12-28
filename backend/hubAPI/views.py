import os
import json
import hashlib
import logging
import datetime
import tempfile
import time
import unicodedata
from decimal import Decimal, InvalidOperation
from django.core.exceptions import ValidationError
from django.db.models import F, QuerySet, Sum, Q, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from .password_reset import LoginThrottle
from .utils import custom_server_error_response, custom_success_response, custom_user_error_response, request_wallet, wallet_payload
from hubModels.cycles import cycle_bounds, cycle_month
from hubModels.serializers import MyTokenObtainPairSerializer
from hubModels.models import (HubUser, Transaction, CustomLabel, SavingPlan, CategoryBudget, Wallet, InvoiceImportBatch, CreditCardDetails,
                              SavingPlanContribution, DebtLoan, DebtPayment, calculate_installment_schedule_data)
from rest_framework.response import Response
from rest_framework.decorators import api_view, permission_classes
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated, AllowAny
import uuid
from hubModels.serializers import (SavingPlanSerializer, WalletSerializer, TransactionSerializer,
                                  CategoryBudgetSerializer, SavingPlanContributionSerializer,
                                  DebtLoanSerializer, DebtPaymentSerializer)

from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from datetime import date
from datetime import timedelta
from hubModels.serializers import LabelSerializer
from hubModels.importer import InvoiceImporter, InvoiceProcessingException, parse_date
from django.conf import settings
from django.db import IntegrityError, transaction as db_transaction

logger = logging.getLogger(__name__)


def _set_refresh_cookie(response, token):
    response.set_cookie(
        key=settings.SIMPLE_JWT["AUTH_COOKIE"],
        value=token,
        domain=settings.SIMPLE_JWT["AUTH_COOKIE_DOMAIN"],
        path=settings.SIMPLE_JWT["AUTH_COOKIE_PATH"],
        max_age=settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"],
        secure=settings.SIMPLE_JWT["AUTH_COOKIE_SECURE"],
        httponly=settings.SIMPLE_JWT["AUTH_COOKIE_HTTP_ONLY"],
        samesite=settings.SIMPLE_JWT["AUTH_COOKIE_SAMESITE"],
    )


class MyTokenObtainPairView(TokenObtainPairView):
    serializer_class = MyTokenObtainPairSerializer
    throttle_classes = (LoginThrottle,)

    def finalize_response(self, request, response, *args, **kwargs):
        if response.status_code == 200:
            self.login_throttle.clear()
        if response.data.get('refresh'):
            _set_refresh_cookie(response, response.data.pop('refresh'))
        return super().finalize_response(request, response, *args, **kwargs)


class MyTokenRefreshView(TokenRefreshView):
    serializer_class = TokenRefreshSerializer

    def post(self, request):
        refresh_token = request.COOKIES.get(settings.SIMPLE_JWT["AUTH_COOKIE"])
        if not refresh_token:
            return Response({'error': 'Refresh token is required'}, status=403)
        try:
            token = RefreshToken(refresh_token)
            # Serialize refresh rotation against password recovery for this user.
            with db_transaction.atomic():
                user = HubUser.objects.select_for_update().filter(
                    id=token.payload.get('user_id'), is_active=True,
                ).first()
                if not user:
                    return Response({'error': 'User not found or inactive'}, status=401)
                if token.get('password_version', 0) != user.password_version:
                    return Response({'error': 'Session revoked'}, status=403)
                serializer = self.get_serializer(data={'refresh': refresh_token})
                serializer.is_valid(raise_exception=True)
        except TokenError:
            return Response({'error': 'Invalid refresh token'}, status=403)

        response = Response({'access_token': serializer.validated_data['access']})
        _set_refresh_cookie(response, serializer.validated_data.get('refresh', refresh_token))
        return response


class LogoutAPIView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)

    def post(self, request):
        refresh_token = request.COOKIES.get(settings.SIMPLE_JWT["AUTH_COOKIE"])
        if refresh_token:
            try:
                RefreshToken(refresh_token).blacklist()
            except TokenError:
                # Missing, expired, malformed or already revoked sessions can still log out.
                pass
        response = Response(status=204)
        response.delete_cookie(
            key=settings.SIMPLE_JWT["AUTH_COOKIE"],
            path=settings.SIMPLE_JWT["AUTH_COOKIE_PATH"],
            domain=settings.SIMPLE_JWT["AUTH_COOKIE_DOMAIN"],
            samesite=settings.SIMPLE_JWT["AUTH_COOKIE_SAMESITE"],
        )
        return response


class ProfileAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        return Response({
            'id': user.pk,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'monthly_cycle_start_day': user.monthly_cycle_start_day,
        }, status=200)

    def put(self, request):
        return self._update_profile(request)

    def patch(self, request):
        return self._update_profile(request)

    def _update_profile(self, request):
        user: HubUser = request.user
        data = request.data
        if not isinstance(data, dict):
            return custom_user_error_response("Dữ liệu không hợp lệ. Vui lòng gửi một đối tượng JSON.", 400)

        cycle_day = data.get('monthly_cycle_start_day', user.monthly_cycle_start_day)
        if type(cycle_day) is not int or not 1 <= cycle_day <= 28:
            return custom_user_error_response('Ngày bắt đầu chu kỳ phải từ 1 đến 28.', 400)
        user.monthly_cycle_start_day = cycle_day

        first_name = data.get('first_name') if 'first_name' in data else data.get('firstName')
        last_name = data.get('last_name') if 'last_name' in data else data.get('lastName')

        if first_name is not None:
            if not isinstance(first_name, str):
                return custom_user_error_response("first_name phải là chuỗi ký tự.", 400)
            first_name = first_name.strip()
            if len(first_name) > 30:
                return custom_user_error_response("first_name không được vượt quá 30 ký tự.", 400)
            user.first_name = first_name

        if last_name is not None:
            if not isinstance(last_name, str):
                return custom_user_error_response("last_name phải là chuỗi ký tự.", 400)
            last_name = last_name.strip()
            if len(last_name) > 30:
                return custom_user_error_response("last_name không được vượt quá 30 ký tự.", 400)
            user.last_name = last_name

        user.save(update_fields=['first_name', 'last_name', 'monthly_cycle_start_day'])

        return Response({
            'id': user.pk,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'monthly_cycle_start_day': user.monthly_cycle_start_day,
        }, status=200)


class WalletAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = WalletSerializer

    def get(self, request):
        user: HubUser = request.user

        wallet = request_wallet(request)
        wallet_serialized = WalletSerializer(wallet)

        return Response(wallet_serialized.data)

    def put(self, request):
        wallet = request_wallet(request)
        payload = request.data
        value_input = payload.get('value') if isinstance(payload, dict) else payload
        previous = None

        try:
            if isinstance(value_input, bool):
                raise InvalidOperation
            value = Decimal(str(value_input))
            if not value.is_finite():
                raise InvalidOperation
            if isinstance(payload, dict):
                previous = Decimal(str(payload.get('previous')))
                if not previous.is_finite():
                    raise InvalidOperation
        except (InvalidOperation, ValueError, TypeError):
            return custom_user_error_response("Entered value needs to be a number. Please try again.", 422)

        try:
            with db_transaction.atomic():
                wallet = type(wallet).objects.select_for_update().get(pk=wallet.pk)
                if previous is not None and wallet.current_amount != previous:
                    return custom_user_error_response("Wallet balance has changed. Review the current balance.", 409)
                wallet.set_balance(value)
        except ValidationError as error:
            return custom_user_error_response(error.messages[0], 422)

        return custom_success_response("Wallet's balance successfully updated!")


class TransactionAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = TransactionSerializer

    def post(self, request):
        user: HubUser = request.user

        data = request.data
        try:
            Transaction.create_from_json(wallet_payload(request), user_pk=user.pk)
        except ValidationError as error:
            return custom_user_error_response(error.message if hasattr(error, 'message') else str(error), 400)
        except PermissionError:
            return custom_user_error_response('Wallet was not found.', 404)

        return custom_success_response("Transaction created with success!")

    def delete(self, request, transaction_pk=None):
        user: HubUser = request.user

        if not transaction_pk:
            return custom_user_error_response("No transaction id was given. Please try again.", 400)

        with db_transaction.atomic():
            try:
                transaction = Transaction.objects.select_for_update(of=('self',)).get(
                    pk=transaction_pk, wallet__user=user)
            except Transaction.DoesNotExist:
                return custom_user_error_response("Không tìm thấy giao dịch.", 404)
            try:
                transaction.delete()
            except ValidationError as error:
                return custom_user_error_response(error.message if hasattr(error, 'message') else str(error), 400)

        return custom_success_response("Transaction deleted with success!")

    def put(self, request, transaction_pk=None):
        user: HubUser = request.user
        pk = transaction_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("No transaction id was given. Please try again.", 400)

        try:
            Transaction.update_from_json(pk, user, request.data)
        except Transaction.DoesNotExist:
            return custom_user_error_response("Không tìm thấy giao dịch.", 404)
        except ValidationError as error:
            return custom_user_error_response(error.message if hasattr(error, 'message') else str(error), 400)

        return custom_success_response("Cập nhật giao dịch thành công!")


class LabelAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = LabelSerializer

    def get(self, request):
        user: HubUser = request.user

        labels = request_wallet(request).get_labels()
        serializer = self.serializer_class(labels, many=True)

        return Response(serializer.data)

    def post(self, request):
        user: HubUser = request.user

        data = request.data
        try:
            CustomLabel.create_from_json(wallet_payload(request), user_pk=user.pk)
        except (PermissionError, ValueError, ValidationError):
            return custom_user_error_response("Thông tin nhãn không hợp lệ.", 400)

        return custom_success_response("Label created with success!")

    def delete(self, request, label_pk=None):
        user: HubUser = request.user

        if not label_pk:
            return custom_user_error_response("No label id was given. Please try again.", 400)

        try:
            label = CustomLabel.objects.get(pk=label_pk, wallet__user=user)
        except CustomLabel.DoesNotExist:
            return custom_user_error_response("Không tìm thấy nhãn.", 404)

        label.delete()

        return custom_success_response("Label deleted with success!")


ALLOWED_UPLOAD_EXTENSIONS = {'.pdf', '.png', '.jpg', '.jpeg', '.webp', '.tiff', '.bmp'}
MAX_UPLOAD_SIZE = 10 * 1024 * 1024  # 10 MB per file
MAX_UPLOAD_FILES = 5
OCR_REQUEST_BUDGET = 45  # Seconds shared by all files; nginx gives up after 60.


def _upload_error(files_list):
    if len(files_list) > MAX_UPLOAD_FILES:
        return custom_user_error_response(f'Mỗi lần chỉ được tải lên tối đa {MAX_UPLOAD_FILES} tệp.', 400)
    for uploaded_file in files_list:
        _, ext = os.path.splitext(uploaded_file.name)
        ext = ext.lower()
        if not ext or ext not in ALLOWED_UPLOAD_EXTENSIONS:
            return custom_user_error_response(
                f"Định dạng tệp '{uploaded_file.name}' không được hỗ trợ. Vui lòng chỉ tải lên tệp PDF hoặc ảnh (PNG, JPG, WEBP).",
                400
            )
        if uploaded_file.size > MAX_UPLOAD_SIZE:
            return custom_user_error_response(
                f"Tệp '{uploaded_file.name}' vượt quá dung lượng tối đa cho phép (10MB).",
                400
            )
    return None


def _save_uploaded_temp_file(uploaded_file, ext: str) -> str:
    with tempfile.NamedTemporaryFile(delete=False, suffix=ext, prefix='mm_import_') as tmp:
        for chunk in uploaded_file.chunks():
            tmp.write(chunk)
        return tmp.name


def _invoice_fingerprint(upload):
    digest = hashlib.sha256()
    for chunk in upload.chunks():
        digest.update(chunk)
    upload.seek(0)
    return digest.hexdigest()


def _existing_invoice_batch(wallet, key, fingerprint):
    if key is None:
        return None
    batch = InvoiceImportBatch.objects.filter(wallet=wallet, key=key).first()
    if batch is None:
        return None
    if batch.fingerprint != fingerprint:
        return Response({'code': 'invoice_import_key_conflict'}, status=409)
    return Response(batch.response)


class ImportInvoicesAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        user: HubUser = request.user

        files_list = request.FILES.getlist('files[]')
        if not files_list:
            return custom_user_error_response("Vui lòng chọn ít nhất một tệp để tải lên.", 400)

        error = _upload_error(files_list)
        if error:
            return error

        institution = request.query_params.get('institution')
        update_wallet = request.query_params.get('updateWallet') in ['1', 'true', 'True', True]
        transaction_type = request.query_params.get('type', None)
        label_value = request.query_params.get('label')
        try:
            label_id = int(label_value) if label_value else None
        except ValueError:
            return custom_user_error_response('Danh mục hoá đơn không hợp lệ.')
        custom_title = request.query_params.get('title', '').strip()

        if update_wallet and not transaction_type:
            return custom_user_error_response('Vui lòng chọn loại giao dịch (Thu hoặc Chi) khi cập nhật số dư ví.', 400)

        reviewed_data = request.data.get('reviewed_invoices')
        duplicate_overrides = set()
        reviewed_label_ids = set()
        key_input = request.data.get('idempotency_key')
        try:
            key = uuid.UUID(key_input) if key_input is not None else None
        except (ValueError, AttributeError, TypeError):
            return custom_user_error_response('Mã yêu cầu nhập hoá đơn không hợp lệ.')
        wallet = request_wallet(request)
        file_fingerprints = [_invoice_fingerprint(upload) for upload in files_list]
        fingerprint = hashlib.sha256(json.dumps([
            file_fingerprints, reviewed_data, update_wallet, transaction_type, label_id,
            institution, custom_title, request.query_params.get('allow_cloud'),
        ]).encode()).hexdigest()

        replay = _existing_invoice_batch(wallet, key, fingerprint)
        if replay is not None:
            return replay

        invoice_data = []
        if reviewed_data is not None:
            try:
                reviewed = json.loads(reviewed_data)
                if not isinstance(reviewed, list) or len(reviewed) != len(files_list):
                    raise ValueError
                for index, item in enumerate(reviewed):
                    if not isinstance(item, dict):
                        raise ValueError
                    title = item.get('title')
                    if not isinstance(title, str) or not title.strip() or len(title.strip()) > 100:
                        raise ValueError
                    item_label = item.get('label_id', label_id)
                    if item_label is not None and (type(item_label) is not int or not 0 < item_label <= 2**63 - 1):
                        raise ValueError
                    if item_label is not None and 'label_id' in item:
                        reviewed_label_ids.add(item_label)
                    if item.get('allow_duplicate') is True:
                        duplicate_overrides.add(index)
                    invoice_data.append({
                        'title': title.strip(),
                        'value': Transaction._parse_value(item.get('value')),
                        'date': datetime.date.fromisoformat(item.get('date')),
                        'label_id': item_label,
                    })
            except (ValueError, TypeError, ValidationError):
                return custom_user_error_response('Mỗi hoá đơn cần tiêu đề, số tiền và ngày giao dịch hợp lệ.')
        else:
            deadline = time.monotonic() + OCR_REQUEST_BUDGET
            for uploaded_file in files_list:
                ext = os.path.splitext(uploaded_file.name)[1].lower()
                file_path = _save_uploaded_temp_file(uploaded_file, ext)
                try:
                    invoice = InvoiceImporter(
                        file_path, institution, allow_cloud=request.query_params.get('allow_cloud') == '1',
                        deadline=deadline,
                    ).process_file()
                    if not invoice.get('value') or not invoice.get('date'):
                        return custom_user_error_response(InvoiceProcessingException.message)
                    invoice_data.append(invoice)
                except InvoiceProcessingException:
                    return custom_user_error_response(InvoiceProcessingException.message)
                except Exception:
                    logger.exception('Invoice import failed unexpectedly.')
                    return custom_user_error_response(InvoiceProcessingException.message)
                finally:
                    if os.path.exists(file_path):
                        os.remove(file_path)

        optional_data = {
            'update_wallet': update_wallet,
            'wallet_id': wallet.pk,
            'type': transaction_type,
            'label_id': label_id,
            'title': custom_title if reviewed_data is None and len(files_list) == 1 else None,
        }
        try:
            with db_transaction.atomic():
                # One lock orders retries and duplicate checks for this wallet,
                # along with every update of its balance.
                wallet = Wallet.objects.select_for_update().get(pk=wallet.pk, user=user)
                replay = _existing_invoice_batch(wallet, key, fingerprint)
                if replay is not None:
                    return replay
                if reviewed_label_ids and CustomLabel.objects.filter(wallet=wallet, pk__in=reviewed_label_ids).count() != len(reviewed_label_ids):
                    return custom_user_error_response('Danh mục hoá đơn không hợp lệ.')
                if request.data.get('allow_duplicate') != '1':
                    seen = set(Transaction.objects.filter(
                        wallet=wallet, invoice_fingerprint__in=file_fingerprints,
                    ).values_list('invoice_fingerprint', flat=True))
                    duplicates = []
                    duplicate_indices = []
                    for index, (upload, file_fingerprint) in enumerate(zip(files_list, file_fingerprints)):
                        if file_fingerprint in seen and index not in duplicate_overrides:
                            duplicates.append(upload.name)
                            duplicate_indices.append(index)
                        seen.add(file_fingerprint)
                    if duplicates:
                        return Response({'code': 'duplicate_invoice', 'files': duplicates, 'indices': duplicate_indices}, status=409)

                imported_items = []
                for invoice, file_fingerprint in zip(invoice_data, file_fingerprints):
                    tx = Transaction.create_from_import(
                        imported_data=invoice,
                        optional_data={**optional_data, 'label_id': invoice.get('label_id', label_id),
                                       'invoice_fingerprint': file_fingerprint},
                        user=user,
                    )
                    val_num = float(tx.value)
                    imported_items.append({
                        'id': tx.id,
                        'title': tx.title,
                        'value': val_num,
                        'formatted_value': f"{val_num:,.0f} đ".replace(',', '.'),
                        'date': tx.date.strftime('%d/%m/%Y'),
                    })
                result = {
                    'success': True,
                    'message': 'Đã nhập hoá đơn thành công! Vui lòng cập nhật các thông tin còn thiếu.',
                    'imported': imported_items,
                }
                if key is not None:
                    InvoiceImportBatch.objects.create(wallet=wallet, key=key, fingerprint=fingerprint, response=result)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.messages[0] if getattr(error, 'messages', None) else str(error))
            return custom_user_error_response(msg, 400)
        except Wallet.DoesNotExist:
            return custom_user_error_response('Không tìm thấy ví để lưu giao dịch.', 404)

        return Response(result)


class ImportPreviewAPIView(APIView):
    """
    API trích xuất và đọc thông tin từ ảnh biên lai / PDF trước khi lưu giao dịch.
    Trả về dữ liệu đã đọc được (tiêu đề, số tiền, ngày tháng, định dạng) để hiển thị thông báo trực quan cho người dùng.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        files_list = request.FILES.getlist('files[]')
        institution = request.query_params.get('institution')

        if not files_list:
            return custom_user_error_response('Vui lòng chọn ít nhất một tệp để phân tích.', 400)

        error = _upload_error(files_list)
        if error:
            return error

        parsed_results = []
        deadline = time.monotonic() + OCR_REQUEST_BUDGET

        for uploaded_file in files_list:
            _, ext = os.path.splitext(uploaded_file.name)
            ext = ext.lower() or '.pdf'
            file_path = _save_uploaded_temp_file(uploaded_file, ext)

            try:
                try:
                    invoice_dict = InvoiceImporter(
                        file_path, institution, allow_cloud=request.query_params.get('allow_cloud') == '1',
                        deadline=deadline,
                    ).process_file()
                except Exception as error:
                    if not isinstance(error, InvoiceProcessingException):
                        logger.exception('Invoice preview failed unexpectedly.')
                    invoice_dict = {'value': None, 'date': None, 'title': None}

                val = invoice_dict.get('value')
                date_val = parse_date(invoice_dict.get('date'))
                title = invoice_dict.get('title')
                formatted_date = date_val.strftime('%d/%m/%Y') if date_val else ''

                val_num = None
                formatted_val = ''
                if val is not None:
                    try:
                        val_num = float(val)
                        formatted_val = f"{val_num:,.0f} đ".replace(',', '.')
                    except (ValueError, TypeError):
                        pass

                parsed_results.append({
                    'file_name': uploaded_file.name,
                    'title': title or 'Giao dịch chuyển khoản',
                    'value': val_num,
                    'formatted_value': formatted_val,
                    'date': date_val.isoformat() if date_val else '',
                    'formatted_date': formatted_date,
                    'institution': institution or 'Ngân hàng Việt Nam (Chung / VietQR)',
                    'is_valid': bool(val_num and formatted_date),
                })
            finally:
                if os.path.exists(file_path):
                    os.remove(file_path)

        return Response({
            'success': True,
            'message': 'Đã phân tích thông tin hoá đơn thành công.',
            'results': parsed_results,
        }, status=200)



@api_view(['GET'])
@permission_classes([AllowAny])
def get_routes(request):
    return Response({'status': 'ok', 'docs': '/api/docs/'})


@api_view(['POST'])
@permission_classes([AllowAny])
def create_user(request):
    data = request.data
    if not isinstance(data, dict):
        return custom_user_error_response("Dữ liệu không hợp lệ.", 400)
    try:
        HubUser.create_from_json(data)
        return Response({"message": "Tạo tài khoản thành công!"}, status=201)
    except ValidationError as e:
        if hasattr(e, 'message_dict'):
            first_err = next(iter(e.message_dict.values()))
            msg = first_err[0] if isinstance(first_err, list) else str(first_err)
        elif hasattr(e, 'message'):
            msg = e.message
        else:
            msg = str(e)
        return custom_user_error_response(msg, 400)
    except IntegrityError:  # Another request took this email after the check above.
        return custom_user_error_response("Email này đã được sử dụng.", 400)
    except Exception:
        logger.exception('User registration failed unexpectedly.')
        return custom_server_error_response("Không thể tạo tài khoản lúc này. Vui lòng thử lại sau.")


class SavingPlanAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = SavingPlanSerializer

    def get(self, request, saving_plan_pk=None):
        user: HubUser = request.user
        if saving_plan_pk:
            try:
                plan = SavingPlan.objects.get(pk=saving_plan_pk, wallet__user=user)
                return Response(self.serializer_class(plan).data)
            except SavingPlan.DoesNotExist:
                return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        plans = request_wallet(request).get_saving_plans().prefetch_related('contributions')
        status_filter = request.query_params.get('status')
        if status_filter:
            plans = [p for p in plans if p.get_status() == status_filter]
        return Response(self.serializer_class(plans, many=True).data)

    def post(self, request):
        user: HubUser = request.user
        try:
            plan = SavingPlan.create_from_json(wallet_payload(request), user_pk=user.pk)
            return Response(self.serializer_class(plan).data, status=201)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)
        except PermissionError:
            return custom_user_error_response('Wallet was not found.', 404)

    def put(self, request, saving_plan_pk=None):
        user: HubUser = request.user
        pk = saving_plan_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("No saving plan id was given. Please try again.", 400)

        try:
            plan = SavingPlan.update_from_json(pk, user, request.data)
            return Response(self.serializer_class(plan).data, status=200)
        except SavingPlan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)

    def patch(self, request, saving_plan_pk=None):
        user: HubUser = request.user
        pk = saving_plan_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("No saving plan id was given. Please try again.", 400)

        try:
            plan = SavingPlan.objects.get(pk=pk, wallet__user=user)
        except SavingPlan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        if 'active' in request.data:
            if not isinstance(request.data['active'], bool):
                return custom_user_error_response("Active must be a boolean.", 400)
            plan.active = request.data['active']
            plan.save(update_fields=['active'])
        else:
            plan.toggle_active()

        return Response(self.serializer_class(plan).data, status=200)

    def delete(self, request, saving_plan_pk=None):
        user: HubUser = request.user
        if not saving_plan_pk:
            return custom_user_error_response("No saving plan id was given. Please try again.", 400)

        try:
            plan = SavingPlan.objects.get(pk=saving_plan_pk, wallet__user=user)
        except SavingPlan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        plan.delete()
        return custom_success_response("Kế hoạch tiết kiệm đã được xoá thành công!")


class SavingPlanContributionAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = SavingPlanContributionSerializer

    def get_plan(self, user: HubUser, saving_plan_pk: int):
        try:
            return SavingPlan.objects.get(pk=saving_plan_pk, wallet__user=user)
        except SavingPlan.DoesNotExist:
            return None

    def get(self, request, saving_plan_pk=None, contribution_pk=None):
        user: HubUser = request.user
        plan = self.get_plan(user, saving_plan_pk)
        if not plan:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        if contribution_pk:
            try:
                contrib = plan.contributions.get(pk=contribution_pk, user=user)
                return Response(self.serializer_class(contrib).data)
            except SavingPlanContribution.DoesNotExist:
                return custom_user_error_response("Không tìm thấy khoản đóng góp.", 404)

        contributions = plan.contributions.filter(user=user)
        return Response(self.serializer_class(contributions, many=True).data)

    def post(self, request, saving_plan_pk=None):
        user: HubUser = request.user
        plan = self.get_plan(user, saving_plan_pk)
        if not plan:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        try:
            idempotency_key = request.data.get('idempotency_key') or request.data.get('idempotencyKey')
            if idempotency_key:
                existing = SavingPlanContribution.objects.filter(
                    user=user, idempotency_key=str(idempotency_key).strip()
                ).first()
                if existing:
                    return Response(self.serializer_class(existing).data, status=200)

            contribution = SavingPlanContribution.create_from_json(
                plan_pk=plan.pk,
                user=user,
                data=request.data,
            )
            return Response(self.serializer_class(contribution).data, status=201)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)
        except SavingPlan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

    def put(self, request, saving_plan_pk=None, contribution_pk=None):
        user: HubUser = request.user
        plan = self.get_plan(user, saving_plan_pk)
        if not plan:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        pk = contribution_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("Thiếu mã khoản đóng góp.", 400)

        try:
            if not plan.contributions.filter(pk=pk, user=user).exists():
                return custom_user_error_response("Không tìm thấy khoản đóng góp.", 404)

            contribution = SavingPlanContribution.update_from_json(pk, user, request.data)
            return Response(self.serializer_class(contribution).data, status=200)
        except SavingPlanContribution.DoesNotExist:
            return custom_user_error_response("Không tìm thấy khoản đóng góp.", 404)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)

    def delete(self, request, saving_plan_pk=None, contribution_pk=None):
        user: HubUser = request.user
        plan = self.get_plan(user, saving_plan_pk)
        if not plan:
            return custom_user_error_response("Không tìm thấy kế hoạch tiết kiệm.", 404)

        if not plan.active:
            return custom_user_error_response(
                {'saving_plan': ['Không thể xóa đóng góp của kế hoạch tiết kiệm đã đóng.']}, 400
            )

        if not contribution_pk:
            return custom_user_error_response("Thiếu mã khoản đóng góp.", 400)

        try:
            contrib = plan.contributions.get(pk=contribution_pk, user=user)
            contrib.delete()
            return custom_success_response("Khoản đóng góp đã được xoá thành công!")
        except SavingPlanContribution.DoesNotExist:
            return custom_user_error_response("Không tìm thấy khoản đóng góp.", 404)


class BudgetAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = CategoryBudgetSerializer

    def get(self, request, budget_pk=None):
        user: HubUser = request.user
        wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        if budget_pk:
            try:
                budget = wallet.category_budgets.select_related('label').get(pk=budget_pk)
                serializer = self.serializer_class(budget)
                return Response(serializer.data)
            except CategoryBudget.DoesNotExist:
                return custom_user_error_response("Không tìm thấy ngân sách.", 404)

        month_param = request.query_params.get('month')
        year_param = request.query_params.get('year')

        today = timezone.localdate()
        default_year, default_month = cycle_month(today, user.monthly_cycle_start_day)
        try:
            month = int(month_param) if month_param else default_month
            year = int(year_param) if year_param else default_year
        except (TypeError, ValueError):
            return custom_user_error_response("Month and year must be valid integers.", 400)

        if month < 1 or month > 12:
            return custom_user_error_response("Month must be between 1 and 12.", 400)
        if year < 2000 or year > 2100:
            return custom_user_error_response("Year must be between 2000 and 2100.", 400)

        budgets = wallet.category_budgets.filter(
            year=year, month=month
        ).select_related('label').order_by('label__name')

        # Single aggregated query to compute actual expense spending by label for this month
        # Excludes earnings, transfers, and transactions belonging to other users.
        expenses_by_label = dict(
            Transaction.objects.filter(
                wallet=wallet,
                type='EXPENSE',
                is_transfer=False,
                date__range=cycle_bounds(year, month, user.monthly_cycle_start_day),
                label__isnull=False,
            ).values('label_id').annotate(total=Sum('value')).values_list('label_id', 'total')
        )

        serializer = self.serializer_class(
            budgets,
            many=True,
            context={'expenses_by_label': expenses_by_label}
        )
        return Response(serializer.data)

    def post(self, request):
        user: HubUser = request.user
        try:
            budget = CategoryBudget.create_from_json(wallet_payload(request), user_pk=user.pk)
            serializer = self.serializer_class(budget)
            return Response(serializer.data, status=201)
        except ValidationError as error:
            msg = error.message if hasattr(error, 'message') else str(error)
            if hasattr(error, 'message_dict'):
                for k, v in error.message_dict.items():
                    msg = v[0] if isinstance(v, list) and v else str(v)
                    break
            return custom_user_error_response(msg, 400)
        except PermissionError:
            return custom_user_error_response("Wallet was not found.", 404)

    def put(self, request, budget_pk=None):
        user: HubUser = request.user
        pk = budget_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("No budget id was given. Please try again.", 400)

        try:
            budget = CategoryBudget.update_from_json(pk, user, request.data)
            serializer = self.serializer_class(budget)
            return Response(serializer.data, status=200)
        except CategoryBudget.DoesNotExist:
            return custom_user_error_response("Không tìm thấy ngân sách.", 404)
        except ValidationError as error:
            msg = error.message if hasattr(error, 'message') else str(error)
            if hasattr(error, 'message_dict'):
                for k, v in error.message_dict.items():
                    msg = v[0] if isinstance(v, list) and v else str(v)
                    break
            return custom_user_error_response(msg, 400)

    def delete(self, request, budget_pk=None):
        user: HubUser = request.user
        pk = budget_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("No budget id was given. Please try again.", 400)

        try:
            budget = CategoryBudget.objects.get(pk=pk, wallet__user=user)
        except CategoryBudget.DoesNotExist:
            return custom_user_error_response("Không tìm thấy ngân sách.", 404)

        budget.delete()
        return custom_success_response("Ngân sách đã được xoá thành công!")


class BudgetSummaryAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        month_param = request.query_params.get('month')
        year_param = request.query_params.get('year')

        today = timezone.localdate()
        default_year, default_month = cycle_month(today, user.monthly_cycle_start_day)
        try:
            month = int(month_param) if month_param else default_month
            year = int(year_param) if year_param else default_year
        except (TypeError, ValueError):
            return custom_user_error_response("Month and year must be valid integers.", 400)

        if month < 1 or month > 12:
            return custom_user_error_response("Month must be between 1 and 12.", 400)
        if year < 2000 or year > 2100:
            return custom_user_error_response("Year must be between 2000 and 2100.", 400)

        cycle_range = cycle_bounds(year, month, user.monthly_cycle_start_day)
        budgets = wallet.category_budgets.filter(year=year, month=month).select_related('label')

        expenses_by_label = dict(
            Transaction.objects.filter(
                wallet=wallet,
                type='EXPENSE',
                is_transfer=False,
                date__range=cycle_range,
                label__isnull=False,
            ).values('label_id').annotate(total=Sum('value')).values_list('label_id', 'total')
        )

        total_budget = Decimal('0.00')
        total_spent = Decimal('0.00')
        normal_count = 0
        approaching_count = 0
        exceeded_count = 0

        for b in budgets:
            spent = expenses_by_label.get(b.label_id, Decimal('0.00'))
            total_budget += b.amount
            total_spent += spent
            budget_status = CategoryBudget.summarize_spending(b.amount, spent)['status']
            if budget_status == 'exceeded':
                exceeded_count += 1
            elif budget_status == 'approaching':
                approaching_count += 1
            else:
                normal_count += 1

        total_remaining = max(Decimal('0.00'), total_budget - total_spent)
        overall_percentage = round(float(total_spent / total_budget * 100), 2) if total_budget > 0 else 0.0

        # Total monthly expenses across all categories (including uncategorized/unbudgeted)
        total_monthly_expenses = Transaction.objects.filter(
            wallet=wallet,
            type='EXPENSE',
            is_transfer=False,
            date__range=cycle_range,
        ).aggregate(total=Sum('value'))['total'] or Decimal('0.00')

        unbudgeted_spent = max(Decimal('0.00'), total_monthly_expenses - total_spent)

        return Response({
            'month': month,
            'year': year,
            'cycle_start': cycle_bounds(year, month, user.monthly_cycle_start_day)[0].isoformat(),
            'cycle_end': cycle_bounds(year, month, user.monthly_cycle_start_day)[1].isoformat(),
            'total_budget': f"{total_budget:.2f}",
            'total_spent': f"{total_spent:.2f}",
            'total_remaining': f"{total_remaining:.2f}",
            'overall_percentage': overall_percentage,
            'total_monthly_expenses': f"{total_monthly_expenses:.2f}",
            'unbudgeted_spent': f"{unbudgeted_spent:.2f}",
            'budget_count': budgets.count(),
            'status_counts': {
                'normal': normal_count,
                'approaching': approaching_count,
                'exceeded': exceeded_count,
            }
        })


def remove_vietnamese_accents(text: str) -> str:
    if not text:
        return ""
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D")
    return unicodedata.normalize("NFC", text)


NON_ESSENTIAL_KEYWORDS = [
    'giải trí', 'giai tri',
    'cà phê', 'ca phe', 'cafe',
    'mua sắm', 'mua sam',
    'du lịch', 'du lich',
    'tiêu dùng', 'tieu dung',
    'shopping', 'entertainment', 'coffee', 'party', 'leisure',
    'quà tặng', 'qua tang',
    'game',
    'ăn vặt', 'an vat',
    'xem phim',
]


def is_category_non_essential(name: str) -> bool:
    if not name:
        return False
    name_lower = name.lower()
    name_unaccented = remove_vietnamese_accents(name_lower)
    return any(kw in name_lower or kw in name_unaccented for kw in NON_ESSENTIAL_KEYWORDS)


class BudgetCheckImpactAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        user: HubUser = request.user
        wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        label_id = request.data.get('label_id') or request.data.get('label')
        if isinstance(label_id, dict):
            label_id = label_id.get('id')

        if not label_id:
            return Response({
                'has_budget': False,
                'budget_amount': '0.00',
                'spent_before': '0.00',
                'spent_after': '0.00',
                'percent_before': 0.0,
                'percent_after': 0.0,
                'overspent_amount': '0.00',
                'status': 'normal',
            })

        # Object-level authorization: ensure label belongs to this user's wallet
        try:
            label = CustomLabel.objects.get(pk=label_id, wallet=wallet)
        except (CustomLabel.DoesNotExist, ValueError, TypeError):
            return custom_user_error_response("Không tìm thấy danh mục.", 404)

        # Parse date
        date_raw = request.data.get('date')
        target_date = timezone.localdate()
        if date_raw:
            try:
                target_date = Transaction._parse_date(date_raw)
            except ValidationError:
                return custom_user_error_response("Ngày giao dịch không hợp lệ.", 400)

        year, month = cycle_month(target_date, user.monthly_cycle_start_day)

        budget = CategoryBudget.objects.filter(
            wallet=wallet, label=label, month=month, year=year
        ).first()

        if not budget:
            return Response({
                'has_budget': False,
                'budget_amount': '0.00',
                'spent_before': '0.00',
                'spent_after': '0.00',
                'percent_before': 0.0,
                'percent_after': 0.0,
                'overspent_amount': '0.00',
                'status': 'normal',
            })

        spent_before = budget.get_spent()

        val_raw = request.data.get('value', 0)
        try:
            if isinstance(val_raw, str):
                val_raw = val_raw.replace(',', '').replace(' ', '')
            added_val = Decimal(str(val_raw))
            if not added_val.is_finite() or added_val < 0:
                added_val = Decimal('0.00')
        except (InvalidOperation, TypeError, ValueError):
            added_val = Decimal('0.00')

        spent_after = spent_before + added_val
        after_summary = CategoryBudget.summarize_spending(budget.amount, spent_after)
        percent_before = round(float(spent_before / budget.amount) * 100, 2) if budget.amount > 0 else 0.0

        return Response({
            'has_budget': True,
            'budget_amount': f"{budget.amount:.2f}",
            'spent_before': f"{spent_before:.2f}",
            'spent_after': f"{spent_after:.2f}",
            'percent_before': percent_before,
            'percent_after': after_summary['percentage'],
            'overspent_amount': f"{max(Decimal('0.00'), spent_after - budget.amount):.2f}",
            'status': after_summary['status'],
        })


class BudgetRebalanceAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        user: HubUser = request.user
        wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        data = request.data
        from_label_id = data.get('from_label_id')
        to_label_id = data.get('to_label_id')
        default_year, default_month = cycle_month(timezone.localdate(), user.monthly_cycle_start_day)
        amount_raw = data.get('amount')
        month_raw = data.get('month', default_month)
        year_raw = data.get('year', default_year)

        if not from_label_id or not to_label_id:
            return custom_user_error_response("Vui lòng cung cấp đầy đủ danh mục nguồn và đích.", 400)

        if str(from_label_id) == str(to_label_id):
            return custom_user_error_response("Danh mục nguồn và danh mục đích không được trùng nhau.", 400)

        try:
            month = int(month_raw)
            year = int(year_raw)
            if month < 1 or month > 12 or year < 2000 or year > 2100:
                raise ValueError
        except (TypeError, ValueError):
            return custom_user_error_response("Tháng và năm không hợp lệ.", 400)

        try:
            if isinstance(amount_raw, str):
                amount_raw = amount_raw.replace(',', '').replace(' ', '')
            amount = Decimal(str(amount_raw))
            if not amount.is_finite() or amount <= 0:
                return custom_user_error_response("Số tiền tái cân bằng phải lớn hơn 0.", 400)
            if len(amount.as_tuple().digits) > 15 or -amount.as_tuple().exponent > 2:
                return custom_user_error_response("Số tiền không hợp lệ (tối đa 15 chữ số và 2 chữ số thập phân).", 400)
        except (InvalidOperation, TypeError, ValueError):
            return custom_user_error_response("Số tiền tái cân bằng không hợp lệ.", 400)

        try:
            with db_transaction.atomic():
                budgets = list(
                    CategoryBudget.objects.select_for_update()
                    .filter(wallet=wallet, month=month, year=year, label_id__in=[from_label_id, to_label_id])
                    .order_by('pk')
                )
                from_budget = next((b for b in budgets if str(b.label_id) == str(from_label_id)), None)
                to_budget = next((b for b in budgets if str(b.label_id) == str(to_label_id)), None)

                if not from_budget:
                    return custom_user_error_response("Không tìm thấy ngân sách nguồn.", 404)

                if not to_budget:
                    return custom_user_error_response("Không tìm thấy ngân sách đích.", 404)

                from_spent = from_budget.get_spent()
                if from_budget.amount - amount < from_spent:
                    return custom_user_error_response("Ngân sách nguồn sau khi giảm không được nhỏ hơn số tiền đã chi.", 400)

                from_budget.amount -= amount
                to_budget.amount += amount
                from_budget.save(update_fields=['amount', 'updated_at'])
                to_budget.save(update_fields=['amount', 'updated_at'])
        except Exception:
            logger.exception('Budget rebalance failed.')
            return custom_server_error_response(
                "Đã có lỗi xảy ra trong quá trình xử lý tái cân bằng. Giao dịch đã được hoàn tác.", 500
            )

        return Response({
            'message': 'Tái cân bằng ngân sách thành công!',
            'from_budget': CategoryBudgetSerializer(from_budget).data,
            'to_budget': CategoryBudgetSerializer(to_budget).data,
        })


class BudgetRebalanceSuggestionsAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Wallet was not found.", 404)

        label_id = request.query_params.get('label_id')
        month_param = request.query_params.get('month')
        year_param = request.query_params.get('year')

        today = timezone.localdate()
        default_year, default_month = cycle_month(today, user.monthly_cycle_start_day)
        try:
            month = int(month_param) if month_param else default_month
            year = int(year_param) if year_param else default_year
        except (TypeError, ValueError):
            return custom_user_error_response("Month and year must be valid integers.", 400)

        if month < 1 or month > 12 or year < 2000 or year > 2100:
            return custom_user_error_response("Month or year outside valid range.", 400)

        deficit = Decimal('0.00')
        if label_id:
            try:
                target_budget = CategoryBudget.objects.get(
                    wallet=wallet, label_id=label_id, month=month, year=year
                )
                target_spent = target_budget.get_spent()
                if target_spent > target_budget.amount:
                    deficit = target_spent - target_budget.amount
            except CategoryBudget.DoesNotExist:
                if not CustomLabel.objects.filter(pk=label_id, wallet=wallet).exists():
                    return custom_user_error_response("Không tìm thấy danh mục.", 404)
                deficit = Decimal('0.00')

        cycle_start, cycle_end = cycle_bounds(year, month, user.monthly_cycle_start_day)
        month_progress = max(0.0, min(1.0, ((today - cycle_start).days + 1) / ((cycle_end - cycle_start).days + 1)))

        if month_progress <= 0.5:
            return Response([])

        source_budgets_qs = wallet.category_budgets.filter(
            year=year, month=month
        ).select_related('label')

        if label_id:
            source_budgets_qs = source_budgets_qs.exclude(label_id=label_id)

        expenses_by_label = dict(
            Transaction.objects.filter(
                wallet=wallet,
                type='EXPENSE',
                is_transfer=False,
                date__range=(cycle_start, cycle_end),
                label__isnull=False,
            ).values('label_id').annotate(total=Sum('value')).values_list('label_id', 'total')
        )

        all_underused = []
        for b in source_budgets_qs:
            spent = expenses_by_label.get(b.label_id, Decimal('0.00'))
            if b.amount <= 0:
                continue
            spent_ratio = spent / b.amount
            if spent_ratio >= Decimal('0.60'):
                continue

            available_rebalance = max(Decimal('0.00'), b.amount - spent)
            if available_rebalance <= 0:
                continue

            all_underused.append({
                'budget_id': b.id,
                'label_id': b.label.id,
                'label_name': b.label.name,
                'label_color': b.label.color,
                'amount': f"{b.amount:.2f}",
                'spent': f"{spent:.2f}",
                'available_rebalance': f"{available_rebalance:.2f}",
                'spent_percentage': round(float(spent_ratio * 100), 2),
                'is_non_essential': is_category_non_essential(b.label.name),
            })

        full_cover = [
            c for c in all_underused
            if deficit <= 0 or Decimal(c['available_rebalance']) >= deficit
        ]
        # Fall back to partial-cover sources only when no single budget can cover the full deficit.
        candidates = full_cover if full_cover else all_underused
        candidates.sort(key=lambda x: (0 if x['is_non_essential'] else 1, -Decimal(x['available_rebalance'])))

        return Response(candidates)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_transactions(request):
    user: HubUser = request.user
    transactions: QuerySet

    start_date_str = request.query_params.get('start_date')
    end_date_str = request.query_params.get('end_date')
    # number of transactions returned
    limit = request.query_params.get('limit')
    # return only values grouped by date for charts
    chart_type = request.query_params.get('chart_type')
    search = request.query_params.get('search') or request.query_params.get('q')
    type_filter = request.query_params.get('type')
    label_filter = request.query_params.get('label_id')

    transactions = request_wallet(request).transactions.filter(is_transfer=False)

    if type_filter:
        if type_filter not in ('EXPENSE', 'EARNING'):
            return custom_user_error_response('Invalid transaction type.', 400)
        transactions = transactions.filter(type=type_filter)
    if label_filter:
        try:
            label_id = int(label_filter)
            if not 0 < label_id <= 2**63 - 1:
                raise ValueError
        except ValueError:
            return custom_user_error_response('Invalid transaction category.', 400)
        transactions = transactions.filter(label_id=label_id)

    if search and search.strip():
        term = search.strip()
        q_filter = Q(title__icontains=term) | Q(label__name__icontains=term)

        term_upper = term.upper()
        if term_upper in ['EXPENSE', 'CHI', 'KHOẢN CHI', 'KHOAN CHI']:
            q_filter |= Q(type='EXPENSE')
        elif term_upper in ['EARNING', 'THU', 'KHOẢN THU', 'KHOAN THU']:
            q_filter |= Q(type='EARNING')
        elif term_upper in ['RECURRENT', 'RECURRING', 'ĐỊNH KỲ', 'DINH KY', 'LẶP LẠI', 'LAP LAI']:
            q_filter |= Q(recurrent=True)

        clean_numeric = term.replace(',', '').replace('.', '').replace('đ', '').replace('VND', '').strip()
        try:
            val = Decimal(clean_numeric)
            q_filter |= Q(value=val)
        except (InvalidOperation, ValueError):
            pass

        try:
            parsed_d = date.fromisoformat(term)
            q_filter |= Q(date=parsed_d)
        except ValueError:
            pass

        transactions = transactions.filter(q_filter)

    if bool(start_date_str) != bool(end_date_str):
        return custom_user_error_response('Both start_date and end_date are required.', 400)

    if start_date_str and end_date_str:
        try:
            start_date = date.fromisoformat(start_date_str)
            end_date = date.fromisoformat(end_date_str)
        except ValueError:
            return custom_user_error_response('Dates must use YYYY-MM-DD.', 400)
        if start_date > end_date:
            return custom_user_error_response('start_date must not be after end_date.', 400)

        transactions = transactions.filter(date__range=[start_date, end_date])

    try:
        limit = int(limit or 0)
        chart_type = int(chart_type or 0)
    except (TypeError, ValueError):
        return custom_user_error_response('limit and chart_type must be integers.', 400)

    if chart_type == 0:
        transactions = transactions.select_related('label', 'recurrency').order_by('-date', '-id')
        if limit > 0:
            transactions = transactions[:limit]
        transactions_serialized = TransactionSerializer(transactions, many=True)
        return Response(transactions_serialized.data)

    if chart_type == 2:
        # CHART TYPE == 2: Pie chart grouping by labels
        return Response(transactions.expenses().group_by_labels())

    return custom_user_error_response('chart_type must be 0 or 2.', 400)


class DebtAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = DebtLoanSerializer

    def get(self, request, debt_pk=None):
        user: HubUser = request.user
        if debt_pk:
            try:
                debt = DebtLoan.objects.get(pk=debt_pk, wallet__user=user)
                return Response(self.serializer_class(debt).data)
            except DebtLoan.DoesNotExist:
                return custom_user_error_response("Không tìm thấy hợp đồng nợ.", 404)

        debts = request_wallet(request).get_debts().prefetch_related('payments')
        type_filter = request.query_params.get('type')
        if type_filter:
            debts = debts.filter(type=type_filter)

        status_filter = request.query_params.get('status')
        if status_filter:
            debts = [d for d in debts if d.get_computed_status() == status_filter]

        return Response(self.serializer_class(debts, many=True).data)

    def post(self, request):
        user: HubUser = request.user
        try:
            debt = DebtLoan.create_from_json(wallet_payload(request), user_pk=user.pk)
            return Response(self.serializer_class(debt).data, status=201)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)
        except PermissionError as error:
            return custom_user_error_response(str(error), 404)

    def put(self, request, debt_pk=None):
        user: HubUser = request.user
        pk = debt_pk or request.data.get('id')
        if not pk:
            return custom_user_error_response("Mã hợp đồng nợ là bắt buộc.", 400)

        try:
            debt = DebtLoan.update_from_json(pk, user, request.data)
            return Response(self.serializer_class(debt).data, status=200)
        except DebtLoan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy hợp đồng nợ.", 404)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)

    def delete(self, request, debt_pk=None):
        user: HubUser = request.user
        if not debt_pk:
            return custom_user_error_response("Mã hợp đồng nợ là bắt buộc.", 400)

        try:
            debt = DebtLoan.objects.get(pk=debt_pk, wallet__user=user)
        except DebtLoan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy hợp đồng nợ.", 404)

        try:
            debt.delete()
        except DebtLoan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy hợp đồng nợ.", 404)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)
        return custom_success_response("Hợp đồng nợ đã được xoá thành công!")


class DebtPaymentAPIView(APIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = DebtPaymentSerializer

    def get(self, request, debt_pk=None, payment_pk=None):
        user: HubUser = request.user
        try:
            debt = DebtLoan.objects.get(pk=debt_pk, wallet__user=user)
        except DebtLoan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy hợp đồng nợ.", 404)

        if payment_pk:
            try:
                payment = debt.payments.get(pk=payment_pk)
                return Response(self.serializer_class(payment).data)
            except DebtPayment.DoesNotExist:
                return custom_user_error_response("Không tìm thấy khoản thanh toán.", 404)

        return Response(self.serializer_class(debt.payments.all(), many=True).data)

    def post(self, request, debt_pk=None):
        user: HubUser = request.user
        try:
            payment = DebtPayment.create_from_json(debt_pk, user, request.data)
            return Response(self.serializer_class(payment).data, status=201)
        except DebtLoan.DoesNotExist:
            return custom_user_error_response("Không tìm thấy hợp đồng nợ.", 404)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)
        except PermissionError as error:
            return custom_user_error_response(str(error), 404)

    def put(self, request, debt_pk=None, payment_pk=None):
        user: HubUser = request.user
        pid = payment_pk or request.data.get('id')
        if not pid:
            return custom_user_error_response("Mã thanh toán là bắt buộc.", 400)

        try:
            payment = DebtPayment.update_from_json(pid, user, request.data)
            return Response(self.serializer_class(payment).data, status=200)
        except DebtPayment.DoesNotExist:
            return custom_user_error_response("Không tìm thấy khoản thanh toán.", 404)
        except ValidationError as error:
            msg = error.message_dict if hasattr(error, 'message_dict') else (error.message if hasattr(error, 'message') else str(error))
            return custom_user_error_response(msg, 400)
        except PermissionError as error:
            return custom_user_error_response(str(error), 404)

    def delete(self, request, debt_pk=None, payment_pk=None):
        user: HubUser = request.user
        if not payment_pk:
            return custom_user_error_response("Mã thanh toán là bắt buộc.", 400)

        try:
            DebtPayment.delete_payment(payment_pk, user)
            return custom_success_response("Khoản thanh toán đã được xoá thành công!")
        except DebtPayment.DoesNotExist:
            return custom_user_error_response("Không tìm thấy khoản thanh toán.", 404)
        except PermissionError as error:
            return custom_user_error_response(str(error), 404)


class DebtSummaryAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        debts = list(
            request_wallet(request).get_debts().annotate(
                annotated_paid=Coalesce(Sum('payments__amount'), Value(Decimal('0.00')))
            )
        )
        today = timezone.localdate()
        in_7_days = today + timedelta(days=7)

        total_loan_given_remaining = Decimal('0.00')
        total_debt_borrowed_remaining = Decimal('0.00')
        due_in_7_days_count = 0
        overdue_count = 0

        for debt in debts:
            if debt.status == 'CLOSED':
                continue
            remaining = max(Decimal('0.00'), debt.principal_amount - debt.annotated_paid)
            if remaining > Decimal('0.00'):
                if debt.type == 'LOAN_GIVEN':
                    total_loan_given_remaining += remaining
                elif debt.type in ('DEBT_BORROWED', 'INSTALLMENT'):
                    total_debt_borrowed_remaining += remaining

                effective_due = debt.due_date
                if debt.type == 'INSTALLMENT' and debt.installment_months:
                    schedule = calculate_installment_schedule_data(
                        debt.principal_amount,
                        debt.installment_months,
                        debt.start_date,
                        debt.annotated_paid,
                    )
                    next_unpaid = next((item for item in schedule if not item['is_paid']), None)
                    if next_unpaid:
                        effective_due = date.fromisoformat(next_unpaid['due_date'])

                if effective_due:
                    if effective_due < today:
                        overdue_count += 1
                    elif today <= effective_due <= in_7_days:
                        due_in_7_days_count += 1

        return Response({
            'total_loan_given_remaining': f"{total_loan_given_remaining:.2f}",
            'total_debt_borrowed_remaining': f"{total_debt_borrowed_remaining:.2f}",
            'due_in_7_days_count': due_in_7_days_count,
            'overdue_count': overdue_count,
            'total_debts_count': len(debts),
        })


class CashFlowForecastAPIView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        user: HubUser = request.user
        wallet = request_wallet(request)
        if not wallet:
            return custom_user_error_response("Không tìm thấy ví của người dùng.", 404)

        days_param = request.query_params.get('days')
        safety_buffer_param = request.query_params.get('safety_buffer')

        # Validate days (30, 60, 90; default 30)
        if days_param in (None, ''):
            days = 30
        else:
            try:
                days = int(days_param)
            except (ValueError, TypeError):
                return custom_user_error_response("Khoảng thời gian dự báo phải là số nguyên (30, 60 hoặc 90 ngày).", 400)

            if days not in (30, 60, 90):
                return custom_user_error_response("Khoảng thời gian dự báo phải là 30, 60 hoặc 90 ngày.", 400)

        # Validate safety_buffer (Decimal >= 0; default 0)
        if safety_buffer_param in (None, ''):
            safety_buffer = Decimal('0.00')
        else:
            try:
                safety_buffer = Decimal(str(safety_buffer_param))
            except (InvalidOperation, ValueError, TypeError):
                return custom_user_error_response("Ngưỡng an toàn phải là số không âm hợp lệ.", 400)

            if not safety_buffer.is_finite() or safety_buffer < Decimal('0.00'):
                return custom_user_error_response("Ngưỡng an toàn phải là số không âm hợp lệ.", 400)

        from hubModels.services import CashFlowForecastService
        result = CashFlowForecastService.forecast(
            wallet=wallet,
            days=days,
            safety_buffer=safety_buffer,
        )

        data = result.to_dict()
        data['is_credit_wallet'] = wallet.wallet_type == 'CREDIT'
        if wallet.wallet_type != 'CREDIT':
            data['unassigned_credit_cards'] = CreditCardDetails.objects.filter(
                wallet__user=user, payment_wallet__isnull=True, credit_limit__gt=F('wallet__current_amount'),
            ).count()
        return Response(data)


