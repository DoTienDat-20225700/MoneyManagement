import io
import math
import os
import tempfile
import time
from types import SimpleNamespace
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase
from PIL import Image
from rest_framework.test import APIClient

from hubModels.factory import TransactionFactory
from hubModels.importer import (
    MAX_OCR_PIXELS, OCR_PASS_TIMEOUT, InvoiceProcessingException, extract_with_gemini, get_ocr_passes,
)

OCR = 'hubModels.importer.pytesseract.image_to_string'


class OcrLimitTests(SimpleTestCase):
    def image(self, size, suffix='.png', **options):
        handle, path = tempfile.mkstemp(suffix=suffix)
        os.close(handle)
        self.addCleanup(os.remove, path)
        Image.new('RGB', size, 'white').save(path, **options)
        return path

    def sizes(self, path):
        with patch(OCR, return_value='text') as ocr:
            self.assertEqual(len(list(get_ocr_passes(path))), ocr.call_count)
        return [
            image.size if isinstance(image, Image.Image) else image.shape[::-1]
            for image in (call.args[0] for call in ocr.call_args_list)
        ]

    def test_every_pass_stays_within_the_pixel_limit(self):
        for size, suffix in (((400, 9000), '.png'), ((1080, 6000), '.png'), ((3000, 4000), '.jpg')):
            with self.subTest(size=size):
                sizes = self.sizes(self.image(size, suffix))
                self.assertGreaterEqual(len(sizes), 4)
                self.assertLessEqual(max(w * h for w, h in sizes), MAX_OCR_PIXELS)
        # A long screenshot keeps most of its width, unlike with a limit on the longest side.
        self.assertGreater(self.sizes(self.image((1080, 6000)))[0][0], 800)

    def test_rotated_photo_is_turned_upright_in_every_pass(self):
        exif = Image.Exif()
        exif[0x0112] = 6
        for size in ((1200, 600), (4000, 3000)):
            with self.subTest(size=size):
                self.assertTrue(all(h > w for w, h in self.sizes(self.image(size, '.jpg', exif=exif))))

    def test_png_that_unpacks_to_a_huge_image_is_not_decoded(self):
        path = self.image((8000, 5000))
        with patch('PIL.ImageFile.ImageFile.load') as load, patch(OCR) as ocr:
            self.assertEqual(list(get_ocr_passes(path)), [])
            load.assert_not_called()
            ocr.assert_not_called()

    def test_only_one_image_is_processed_at_a_time_and_waiting_respects_the_deadline(self):
        path = self.image((600, 600))
        with patch(OCR, return_value='text') as ocr:
            first = get_ocr_passes(path)
            next(first)
            self.assertEqual(list(get_ocr_passes(path, time.monotonic() + 0.1)), [])
            self.assertEqual(ocr.call_count, 1)
            first.close()
            self.assertEqual(next(get_ocr_passes(path, time.monotonic() + 1)), 'text')

    def test_gemini_receives_a_reduced_jpeg(self):
        with self.settings(GEMINI_API_KEY='AIza-test'), patch('hubModels.importer.genai.Client') as client:
            generate = client.return_value.models.generate_content
            generate.return_value = SimpleNamespace(text='{"value": 1}')
            extract_with_gemini(self.image((3000, 4000)))
        blob = generate.call_args.kwargs['contents'][0].inline_data
        self.assertEqual(blob.mime_type, 'image/jpeg')
        width, height = Image.open(io.BytesIO(blob.data)).size
        self.assertLessEqual(width * height, MAX_OCR_PIXELS)

    def test_each_pass_has_a_timeout_and_a_timed_out_pass_does_not_end_the_scan(self):
        with patch(OCR, side_effect=[RuntimeError('Tesseract process timeout'), 'text', '', '', '']) as ocr:
            self.assertEqual(list(get_ocr_passes(self.image((600, 600)))), ['text'])
        self.assertTrue(all(call.kwargs['timeout'] == OCR_PASS_TIMEOUT for call in ocr.call_args_list))

    def test_passes_stop_at_the_deadline(self):
        def slow(*args, timeout, **kwargs):
            self.assertTrue(0 < timeout <= 0.2)
            time.sleep(timeout)
            return ''
        with patch(OCR, side_effect=slow) as ocr:
            self.assertEqual(list(get_ocr_passes(self.image((600, 600)), time.monotonic() + 0.2)), [])
        self.assertLess(ocr.call_count, 5)

    def test_hanging_gemini_leaves_time_for_local_ocr(self):
        now = [0.0]

        def hang(*, config, **kwargs):
            now[0] += config['http_options']['timeout'] / 1000
            raise TimeoutError

        with self.settings(GEMINI_API_KEY='AIza-test'), patch('hubModels.importer.genai.Client') as client, \
                patch('hubModels.importer.time', SimpleNamespace(monotonic=lambda: now[0])):
            client.return_value.models.generate_content.side_effect = hang
            self.assertIsNone(extract_with_gemini(self.image((100, 100)), deadline=45))
        client.return_value.models.generate_content.assert_called()
        self.assertLessEqual(now[0], 45 - OCR_PASS_TIMEOUT)


class UploadLimitTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(TransactionFactory().create_user())

    def files(self, count):
        return {'files[]': [SimpleUploadedFile(f'{index}.pdf', b'x') for index in range(count)]}

    def test_more_than_five_files_are_rejected_before_any_work(self):
        with patch('hubAPI.views.InvoiceImporter') as importer:
            for url in ('/api/import/', '/api/import/preview/'):
                with self.subTest(url=url):
                    self.assertEqual(self.client.post(url, self.files(6), format='multipart').status_code, 400)
            importer.assert_not_called()

    def test_files_after_the_budget_come_back_empty_for_manual_entry(self):
        with patch('hubAPI.views.OCR_REQUEST_BUDGET', 0), patch('hubModels.importer.PdfReader') as reader:
            response = self.client.post('/api/import/preview/', self.files(5), format='multipart')
            reader.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['is_valid'] for item in response.data['results']], [False] * 5)

    def test_all_files_get_the_same_deadline(self):
        with patch('hubAPI.views.InvoiceImporter') as importer:
            importer.return_value.process_file.side_effect = InvoiceProcessingException
            self.client.post('/api/import/preview/', self.files(3), format='multipart')
        deadlines = {call.kwargs['deadline'] for call in importer.call_args_list}
        self.assertEqual(len(deadlines), 1)
        self.assertTrue(math.isfinite(deadlines.pop()))
