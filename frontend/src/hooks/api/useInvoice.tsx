import { TypeOption } from "../../enums/Enums";
import useAxiosPrivate from "../useAxiosPrivate";

export interface ParsedInvoiceResult {
  file_name: string;
  title: string;
  value: number | null;
  formatted_value: string;
  date: string;
  formatted_date: string;
  institution: string;
  is_valid: boolean;
}

export interface ReviewedInvoice {
  title: string;
  value: string;
  date: string;
  label_id?: number | null;
  allow_duplicate?: boolean;
}

export interface ImportedTransactionItem {
  id: number;
  title: string;
  value: number;
  formatted_value: string;
  date: string;
}

export interface UploadInvoiceResponse {
  success: boolean;
  message: string;
  imported?: ImportedTransactionItem[];
}

export function useInvoice() {
  const axiosPrivate = useAxiosPrivate();

  async function previewInvoices({
    invoices,
    institution,
    signal,
  }: {
    invoices: FileList;
    institution?: string;
    signal?: AbortSignal;
  }): Promise<ParsedInvoiceResult[]> {
    const files = Array.from(invoices);
    const containsImage = files.some(({ name }) => /\.(png|jpe?g|webp)$/i.test(name));
    const params = new URLSearchParams({ institution: institution ?? "", allow_cloud: containsImage ? "1" : "0" });
    const endpoint = `/import/preview/?${params}`;
    const formData = new FormData();
    for (const file of files) formData.append("files[]", file);
    const response = await axiosPrivate.post<{ results: ParsedInvoiceResult[] }>(endpoint, formData, {
      headers: { "Content-Type": "multipart/form-data" }, signal,
    });
    return response.data.results;
  }

  async function uploadInvoices({ invoices, reviewedInvoices, type, updateWallet, idempotencyKey }: {
    invoices: File[];
    reviewedInvoices: ReviewedInvoice[];
    type: TypeOption;
    updateWallet: boolean;
    idempotencyKey: string;
  }): Promise<UploadInvoiceResponse> {
    const params = new URLSearchParams({ type, updateWallet: updateWallet ? "1" : "0" });
    const formData = new FormData();
    for (const file of Array.from(invoices)) formData.append("files[]", file);
    formData.append("reviewed_invoices", JSON.stringify(reviewedInvoices));
    formData.append("idempotency_key", idempotencyKey);
    const response = await axiosPrivate.post<UploadInvoiceResponse>(`/import/?${params}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  }

  return { uploadInvoices, previewInvoices };
}

