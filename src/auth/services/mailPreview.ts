import API from "../../services/http";

export interface MailPreviewMessage {
  id: string;
  to: string;
  subject: string;
  body: string;
  createdAt: string;
  actionUrl?: string;
}

export async function queueMailPreview(
  message: Omit<MailPreviewMessage, "id" | "createdAt">,
): Promise<void> {
  await API.post("/mailPreview", {
    ...message,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  });
}

interface MailPreviewPage {
  data: MailPreviewMessage[];
}

export async function getMailPreviewMessages(): Promise<MailPreviewMessage[]> {
  const response = await API.get<MailPreviewPage>("/mailPreview", {
    params: { _page: 1, _per_page: 100, _sort: "-createdAt" },
  });
  return response.data.data;
}

export async function clearMailPreviewMessages(): Promise<void> {
  const messages = await getMailPreviewMessages();
  await Promise.all(
    messages.map((message) => API.delete(`/mailPreview/${encodeURIComponent(message.id)}`)),
  );
}

