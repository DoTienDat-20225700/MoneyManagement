import { CashFlowForecastResponse, ForecastParams } from "../../models/CashFlowForecast";
import useAxiosPrivate from "../useAxiosPrivate";

export function useForecast() {
  const axiosPrivate = useAxiosPrivate();

  async function getCashFlowForecast(params?: ForecastParams): Promise<CashFlowForecastResponse> {
    const cleanParams: Record<string, string | number> = {};
    if (params?.days) cleanParams.days = params.days;
    if (params?.safety_buffer !== undefined && params?.safety_buffer !== "") {
      cleanParams.safety_buffer = params.safety_buffer;
    }

    const response = await axiosPrivate.get("/forecast/cashflow/", { params: cleanParams });
    return response.data as CashFlowForecastResponse;
  }

  async function downloadHistory(language: "vi" | "en", format: "csv" | "xlsx" = "csv") {
    const ext = format === "xlsx" ? "xlsx" : "csv";
    const response = await axiosPrivate.get(`/forecast/history.${ext}`, {
      params: { lang: language },
      responseType: 'blob',
    });
    const disposition = response.headers['content-disposition'];
    const filename = typeof disposition === 'string'
      ? disposition.match(/filename="([a-z0-9_-]+\.(?:csv|xlsx))"/i)?.[1]
      : undefined;
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename ?? `moneymanager-variable-spending.${ext}`;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  return { getCashFlowForecast, downloadHistory };
}
