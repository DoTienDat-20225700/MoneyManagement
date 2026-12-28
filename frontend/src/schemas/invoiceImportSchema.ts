import { z } from "zod";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILES = 5;
const ACCEPTED_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];

export const invoiceFilesSchema = z.instanceof(FileList)
  .refine((files) => files.length > 0, "err_invoice_req")
  .refine((files) => files.length <= MAX_FILES, "err_file_count")
  .refine((files) => Array.from(files).every((file) => file.size <= MAX_FILE_SIZE), "err_file_size")
  .refine((files) => Array.from(files).every((file) => ACCEPTED_EXTENSIONS.some(
    (extension) => file.name.toLowerCase().endsWith(extension)
  )), "err_file_type");
