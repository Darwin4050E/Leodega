import { useState } from "react";

import { asApiError } from "../api/errors";
import { removeOrganizationMember, type PanelMember } from "../services/organizations";
import { PANEL_COPY } from "../utils/panelCopy";

const REASON_MAX = 200;

interface RemoveMemberModalProps {
  organizationId: number;
  member: PanelMember;
  onClose: () => void;
  onRemoved: (member: PanelMember) => void;
}

/**
 * HUE-03 (escenario 2): confirmation before the organization admin removes a
 * member. The reason is optional and travels to the removed member in their
 * notification. A server message (403, 404, 422) is shown as is.
 */
const RemoveMemberModal = ({ organizationId, member, onClose, onRemoved }: RemoveMemberModalProps) => {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleConfirm = async () => {
    setSubmitting(true);
    setError("");
    try {
      await removeOrganizationMember(organizationId, member.user_id, reason);
      onRemoved(member);
    } catch (err) {
      setError(asApiError(err).response?.data?.message || PANEL_COPY.removeMemberError);
      setSubmitting(false);
    }
  };

  const close = () => {
    if (!submitting) onClose();
  };

  return (
    <div onClick={close} className="fixed inset-0 bg-black/55 flex items-center justify-center z-[2200] px-5">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-member-title"
        className="bg-white rounded-2xl w-full max-w-[420px] shadow-2xl overflow-hidden"
      >
        <div className="px-6 pt-6">
          <h4 id="remove-member-title" className="text-lg font-bold text-gray-900 m-0 mb-2">
            {PANEL_COPY.removeMemberTitle}
          </h4>
          <p className="text-sm text-gray-500 m-0 leading-relaxed">{PANEL_COPY.removeMemberBody(member.name)}</p>
        </div>

        <div className="px-6 pt-4">
          <label htmlFor="remove-member-reason" className="block text-sm font-semibold text-gray-700 mb-1.5">
            {PANEL_COPY.removeMemberReasonLabel}
          </label>
          <textarea
            id="remove-member-reason"
            value={reason}
            maxLength={REASON_MAX}
            rows={3}
            disabled={submitting}
            placeholder={PANEL_COPY.removeMemberReasonPlaceholder}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-leodega-200"
          />
          <p className="m-0 text-right text-xs text-gray-400">
            {reason.length}/{REASON_MAX}
          </p>
          {error && (
            <p className="text-sm text-red-600 mt-2 mb-0" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 pt-5 pb-6 flex gap-2.5 justify-end">
          <button
            type="button"
            onClick={close}
            disabled={submitting}
            className="px-4 py-2.5 bg-white text-gray-700 border border-gray-300 rounded-lg text-sm font-semibold disabled:opacity-50"
          >
            {PANEL_COPY.removeMemberCancel}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? PANEL_COPY.removeMemberSubmitting : PANEL_COPY.removeMemberConfirm}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RemoveMemberModal;
