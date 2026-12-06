from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from hubModels.models import ScheduledJobLog


class ScheduledJobsLogAPIView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        """Lấy danh sách nhật ký thực thi các tác vụ nền định kỳ (Cron / Scheduled Jobs)."""
        try:
            limit = max(1, min(50, int(request.query_params.get('limit', 20))))
        except (TypeError, ValueError):
            limit = 20
        logs = ScheduledJobLog.objects.all()[:limit]

        data = [
            {
                'id': log.id,
                'job_name': log.job_name,
                'status': log.status,
                'started_at': log.started_at.isoformat(),
                'finished_at': log.finished_at.isoformat() if log.finished_at else None,
                'duration_seconds': str(log.duration_seconds) if log.duration_seconds is not None else None,
                'items_processed': log.items_processed,
                'details': log.details,
                'error_message': log.error_message,
            }
            for log in logs
        ]
        return Response({'success': True, 'logs': data}, status=status.HTTP_200_OK)
