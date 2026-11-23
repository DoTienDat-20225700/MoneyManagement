from typing import Union
from django.http import JsonResponse


def request_wallet(request):
    from hubModels.models import Wallet
    from rest_framework.exceptions import NotFound
    try:
        return request.user.get_wallet(request.headers.get('X-Wallet-Id'))
    except (Wallet.DoesNotExist, ValueError, TypeError):
        raise NotFound('Không tìm thấy ví của bạn.')


def wallet_payload(request):
    if not isinstance(request.data, dict):
        return request.data
    return {**request.data, 'wallet_id': request_wallet(request).pk}


def custom_server_error_response(error_message: str = '', status_code=500):
    if 500 <= status_code < 600:
        return JsonResponse({'success': False, 'message': error_message}, status=status_code)
    raise ValueError("status_code for server error must be between 500 and 599.")


def custom_user_error_response(error_message: str = '', status_code=400):
    if 400 <= status_code < 500:
        return JsonResponse({'success': False, 'message': error_message}, status=status_code)
    raise ValueError("status_code for user error must be between 400 and 499.")


def custom_success_response(success_message: Union[str, dict] = '', status_code=200):
    if 200 <= status_code < 300:
        response = {'success': True, 'message': success_message}
        return JsonResponse(response, status=status_code)

    raise ValueError("status_code for success response must be between 200 and 299.")
