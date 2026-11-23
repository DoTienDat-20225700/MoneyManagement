import os
import re
from pathlib import Path
import sqlite3
import subprocess
import tempfile

from django.core.management.base import BaseCommand, CommandError
from django.db import connection


class Command(BaseCommand):
    help = 'Create a private SQLite snapshot or PostgreSQL custom-format backup; never overwrite an existing file.'

    def add_arguments(self, parser):
        parser.add_argument('--output', required=True)
        parser.add_argument(
            '--postgres-container', help='Use pg_dump from this local PostgreSQL container.')

    def handle(self, *args, **options):
        output = Path(options['output']).expanduser().resolve()
        if output.exists():
            raise CommandError(
                'Tệp đích đã tồn tại; hãy dùng tên bản sao lưu mới.')
        output.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(
            prefix='.mm-backup-', dir=output.parent)
        os.close(fd)
        try:
            if connection.vendor == 'sqlite':
                connection.ensure_connection()
                with sqlite3.connect(temporary) as destination:
                    connection.connection.backup(destination)
            elif connection.vendor == 'postgresql':
                config = connection.settings_dict
                environment = {**os.environ,
                               'PGPASSWORD': str(config.get('PASSWORD') or '')}
                container = options.get('postgres_container')
                prefix = (['docker', 'exec', '-i', '-e', 'PGPASSWORD', container, 'pg_dump']
                          if container else [os.environ.get('PG_DUMP_BIN', 'pg_dump')])
                version = subprocess.run(
                    [*prefix, '--version'], env=environment, check=True, capture_output=True)
                match = re.search(rb'(\d+)\.', version.stdout)
                server_major = connection.pg_version // 10000
                if not match or int(match[1]) != server_major:
                    raise CommandError(
                        f'Cần pg_dump cùng major với PostgreSQL {server_major}. Chọn PG_DUMP_BIN hoặc --postgres-container.')
                command = [*prefix, '--format=custom', '--no-owner', '--no-acl',
                           '--host', '127.0.0.1' if container else str(
                               config.get('HOST') or 'localhost'),
                           '--port', '5432' if container else str(
                               config.get('PORT') or '5432'),
                           '--username', str(config['USER']), '--dbname', str(config['NAME'])]
                with open(temporary, 'wb') as destination:
                    subprocess.run(command, env=environment, check=True,
                                   stdout=destination, stderr=subprocess.PIPE)
            else:
                raise CommandError('Chỉ hỗ trợ SQLite và PostgreSQL.')
            # link fails if another process created the destination in the meantime.
            os.link(temporary, output)
        except (OSError, subprocess.CalledProcessError) as error:
            raise CommandError(
                'Không thể tạo bản sao lưu. Kiểm tra quyền ghi, kết nối DB và pg_dump nếu dùng PostgreSQL.') from error
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
        self.stdout.write(self.style.SUCCESS(
            f'Đã tạo bản sao lưu: {output} (quyền 0600).'))
