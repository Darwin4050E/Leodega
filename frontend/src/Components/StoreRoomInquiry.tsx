import { useEffect, useId, useRef, useState } from "react";

import { asApiError } from "../api/errors";
import { getMyStoreRoomInquiry, sendStoreRoomInquiry } from "../services/inquiries";
import { INQUIRY_BODY_MAX, INQUIRY_COPY } from "../utils/inquiryCopy";

interface StoreRoomInquiryProps {
  storeRoomId: number | string;
  /** False for a visitor: pressing the button sends them to /login instead. */
  isAuthenticated: boolean;
  /** Opens the form on mount (the client is coming back from /login). */
  autoOpen?: boolean;
  onRequireLogin: () => void;
  onOpenThread: (conversationId: number) => void;
}

/**
 * HUC-04: the client asks the manager a question about this warehouse
 * without leaving the detail page. The question opens (or continues) the
 * client's inquiry thread for this warehouse; the answer is read in
 * "Mis consultas".
 */
const StoreRoomInquiry = ({
  storeRoomId,
  isAuthenticated,
  autoOpen = false,
  onRequireLogin,
  onOpenThread,
}: StoreRoomInquiryProps) => {
  const fieldId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(autoOpen && isAuthenticated);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [conversationId, setConversationId] = useState<number | null>(null);

  // A client who already asked about this warehouse gets a link to the thread.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    getMyStoreRoomInquiry(storeRoomId)
      .then(({ data }) => {
        if (!cancelled) setConversationId(data.conversation_id);
      })
      .catch(() => {
        // Only a convenience link: the form works without it.
      });
    return () => {
      cancelled = true;
    };
  }, [storeRoomId, isAuthenticated]);

  useEffect(() => {
    if (open) textareaRef.current?.focus();
  }, [open]);

  const handleAsk = () => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    setSent(false);
    setError("");
    setOpen(true);
  };

  const handleSend = async () => {
    const question = body.trim();
    if (question === "") {
      setError(INQUIRY_COPY.emptyError);
      return;
    }

    setSending(true);
    setError("");
    try {
      const { data } = await sendStoreRoomInquiry(storeRoomId, question);
      setConversationId(data.conversation_id);
      setBody("");
      setOpen(false);
      setSent(true);
    } catch (err) {
      const apiError = asApiError(err);
      if (apiError.response?.status === 401) {
        onRequireLogin();
        return;
      }
      setError(apiError.response?.data?.message || INQUIRY_COPY.genericError);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-4">
      {sent && (
        <div role="status" className="mb-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-800">
          {INQUIRY_COPY.sent}
        </div>
      )}

      {!open && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleAsk}
            className="px-4 py-2 bg-white text-purple-700 border border-purple-600 rounded-lg text-sm font-semibold hover:bg-purple-50"
          >
            {INQUIRY_COPY.askButton}
          </button>
          {conversationId !== null && (
            <>
              {!sent && <span className="text-xs text-gray-500">{INQUIRY_COPY.alreadyAsked}</span>}
              <button
                type="button"
                onClick={() => onOpenThread(conversationId)}
                className="text-sm font-semibold text-purple-700 underline hover:text-purple-900"
              >
                {INQUIRY_COPY.viewThread}
              </button>
            </>
          )}
        </div>
      )}

      {open && (
        <div>
          <label htmlFor={fieldId} className="block text-sm font-semibold text-gray-700 mb-1.5">
            {INQUIRY_COPY.formLabel}
          </label>
          <textarea
            id={fieldId}
            ref={textareaRef}
            value={body}
            rows={3}
            maxLength={INQUIRY_BODY_MAX}
            disabled={sending}
            placeholder={INQUIRY_COPY.formPlaceholder}
            onChange={(e) => {
              setBody(e.target.value);
              if (error) setError("");
            }}
            aria-invalid={error !== ""}
            className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-200 ${
              error ? "border-red-400" : "border-gray-300"
            }`}
          />
          {error && (
            <p role="alert" className="m-0 mt-1 text-sm text-red-600">
              {error}
            </p>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError("");
              }}
              disabled={sending}
              className="px-4 py-2 bg-white text-gray-700 border border-gray-300 rounded-lg text-sm font-semibold disabled:opacity-50"
            >
              {INQUIRY_COPY.cancel}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending}
              className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-semibold hover:bg-purple-700 disabled:opacity-50"
            >
              {sending ? INQUIRY_COPY.sending : INQUIRY_COPY.send}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StoreRoomInquiry;
