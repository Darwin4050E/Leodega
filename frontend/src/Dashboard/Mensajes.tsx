import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { INQUIRY_COPY } from "../utils/inquiryCopy";
import { countPending, sortForManager, waitingLabel, type InquiryStatusFields } from "../utils/inquiryStatus";
import { RESERVATION_CHAT_COPY } from "../utils/reservationChat";
import { asApiError } from "../api/errors";
import {
    getMe,
    getConversations,
    getMessages,
    markConversationRead,
    sendMessage as sendMessageRequest,
    createConversation,
} from "../services/conversations";
import { getUsers } from "../services/users";
import HeaderTendant from "../Components/HeaderTendant";
import { Send, Plus, Search, Paperclip, X } from "lucide-react";

interface User {
    id: number;
    name: string;
    lastname: string;
    /** Only the signed-in user (/me) carries it; HUG-01 keys the manager view on it. */
    role?: string;
}

interface Message {
    id: number;
    body: string | null;
    sender_id: number;
    created_at: string;
    sender: User;
    file_path?: string;
    /** Public URL of the attachment (file_path is the disk path). */
    file_url?: string | null;
    file_type?: string;
    file_name?: string;
}

// HUG-01: inquiry threads also carry inquiry_status and pending_since.
interface Conversation extends InquiryStatusFields {
    id: number;
    // Optional: a conversation fresh from POST /conversations may arrive without it.
    users?: User[];
    last_message?: Message;
    unread_count: number;
    /** HUC-04: the warehouse a pre-booking inquiry is about; null on a general chat. */
    store_room?: { id: number; title: string | null } | null;
    /** HUC-06 / HUG-03: the reservation a chat belongs to; null otherwise. */
    reservation_chat?: {
        reservation_id: number;
        store_room_title: string | null;
        start_date: string;
        end_date: string;
        chat_open: boolean;
        /** Read-only notice for the signed-in user, null while the chat is open. */
        closed_message: string | null;
    } | null;
}

interface MensajesProps {
    // The tenant route renders its own header (it is not nested in <Layout/>),
    // so the chat must fill the height left under it instead of the screen.
    tenantLayout?: boolean;
    /** HUC-04: start on "Mis consultas" (only pre-booking inquiries). */
    inquiriesOnly?: boolean;
}

// An open pre-booking inquiry; once booked it became the reservation chat.
const isInquiry = (conv: Conversation): boolean => Boolean(conv.store_room) && !conv.reservation_chat;

// The warehouse line under the name: a reservation chat (HUC-06, also an
// inquiry that was booked) or an inquiry (HUC-04).
const inquiryLabel = (conv: Conversation): string | null => {
    if (conv.reservation_chat) {
        return RESERVATION_CHAT_COPY.about(
            conv.reservation_chat.store_room_title ?? `#${conv.reservation_chat.reservation_id}`
        );
    }
    if (conv.store_room) {
        return INQUIRY_COPY.inquiryAbout(conv.store_room.title ?? `Bodega #${conv.store_room.id}`);
    }
    return null;
};

const Mensajes = ({ tenantLayout = false, inquiriesOnly = false }: MensajesProps) => {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [onlyInquiries, setOnlyInquiries] = useState(inquiriesOnly);
    const openedUserIdRef = useRef<number | null>(null);
    const openedConversationIdRef = useRef<number | null>(null);
    const [authUser, setAuthUser] = useState<User | null>(null);
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [messageText, setMessageText] = useState("");
    const [users, setUsers] = useState<User[]>([]);
    const [showNewChat, setShowNewChat] = useState(false);
    const [search, setSearch] = useState("");
    // HUC-06: why the last message was refused (e.g. the chat closed meanwhile).
    const [sendError, setSendError] = useState("");

    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    /* ================= LOADERS ================= */

    const loadAuthUser = async () => {
        const res = await getMe();
        setAuthUser(res.data.user);
    };

    // Always loads every chat; "Mis consultas" filters the loaded list, so a
    // thread opened from ?conversationId= is found whatever the filter.
    const loadConversations = async () => {
        const res = await getConversations();
        setConversations(res.data);
        return res.data as Conversation[];
    };

    const loadMessages = async (id: number) => {
        const res = await getMessages(id);
        setMessages(res.data.data);
    };

    const loadUsers = async () => {
        const res = await getUsers();
        setUsers(res.data);
    };

    /* ================= FILE ================= */

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selected = e.target.files?.[0];
        if (!selected) return;

        setFile(selected);

        if (selected.type.startsWith("image/")) {
            setPreview(URL.createObjectURL(selected));
        } else {
            setPreview(null);
        }
    };

    const removeFile = () => {
        setFile(null);
        setPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    /* ================= ACTIONS ================= */

    const openConversation = async (conv: Conversation) => {
        setActiveConversation(conv);
        setSendError("");
        await loadMessages(conv.id);
        await markConversationRead(conv.id);
        loadConversations();
    };

    const sendMessage = async () => {
        if (chatReadOnly) return;
        if (!activeConversation) return;
        if (!messageText.trim() && !file) return;

        const formData = new FormData();
        formData.append("body", messageText);
        if (file) formData.append("file", file);

        setSendError("");
        try {
            await sendMessageRequest(activeConversation.id, formData);
        } catch (error: unknown) {
            // HUC-06 S2: the period may have ended while the chat was open;
            // the server says so and the refreshed list turns it read-only.
            setSendError(asApiError(error).response?.data?.message ?? RESERVATION_CHAT_COPY.sendError);
            const list = await loadConversations();
            const fresh = list.find(conv => conv.id === activeConversation.id);
            if (fresh) setActiveConversation(fresh);
            return;
        }

        setMessageText("");
        removeFile();
        loadMessages(activeConversation.id);
        loadConversations();
    };

    const startConversation = async (userId: number) => {
        const res = await createConversation(userId);
        setShowNewChat(false);
        // Prefer the listed copy: it carries the participants, unread count and
        // warehouse the header needs, whatever the create response includes.
        const list = await loadConversations();
        setActiveConversation(list.find(conv => conv.id === res.data.id) ?? res.data);
        loadMessages(res.data.id);
    };

    /* ================= EFFECTS ================= */

    useEffect(() => {
        loadAuthUser();
        loadConversations();
    }, []);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    useEffect(() => {
        const raw = searchParams.get("userId");
        const userId = raw !== null ? Number(raw) : NaN;
        const isValid = Number.isInteger(userId) && userId > 0;

        if (isValid && openedUserIdRef.current !== userId) {
            openedUserIdRef.current = userId;
            startConversation(userId);
        }

        // HUC-04: "Ver conversación" from a warehouse opens that inquiry thread.
        const rawConversation = searchParams.get("conversationId");
        const conversationId = rawConversation !== null ? Number(rawConversation) : NaN;
        if (Number.isInteger(conversationId) && conversationId > 0 && openedConversationIdRef.current !== conversationId) {
            openedConversationIdRef.current = conversationId;
            loadConversations().then((list) => {
                const target = list.find((conv) => conv.id === conversationId);
                if (target) openConversation(target);
            });
        }

        if (raw !== null || rawConversation !== null) {
            setSearchParams({}, { replace: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    /* ================= FILTER ================= */

    // HUG-01: the manager sees which inquiries wait for an answer.
    const isManager = authUser?.role === "landlord";
    const inquiriesTitle = isManager ? INQUIRY_COPY.managerInquiries : INQUIRY_COPY.myInquiries;

    const matchingConversations = conversations.filter(conv => {
        if (onlyInquiries && !isInquiry(conv)) return false;
        const otherUser = (conv.users ?? []).find(u => u.id !== authUser?.id);
        const haystack = `${otherUser?.name} ${otherUser?.lastname} ${conv.store_room?.title ?? ""}`;
        return haystack.toLowerCase().includes(search.toLowerCase());
    });
    // Scenario 3: in "Consultas", pending ones first, the longest wait on top.
    const filteredConversations =
        isManager && onlyInquiries ? sortForManager(matchingConversations) : matchingConversations;
    const pendingInquiries = isManager ? countPending(conversations) : 0;

    const activeOtherUser = (activeConversation?.users ?? []).find(u => u.id !== authUser?.id);
    const activeInquiryLabel = activeConversation ? inquiryLabel(activeConversation) : null;
    // HUC-06 / HUG-03: a reservation chat outside its active period is read-only.
    const activeReservationChat = activeConversation?.reservation_chat ?? null;
    const chatReadOnly = activeReservationChat !== null && !activeReservationChat.chat_open;
    const chatClosedMessage = chatReadOnly ? activeReservationChat?.closed_message ?? null : null;

    /* ================= UI ================= */

    const chat = (
        <div className={`flex bg-gray-100 ${tenantLayout ? "flex-1 min-h-0" : "h-screen"}`}>

            {/* SIDEBAR */}
            <div className="w-1/4 bg-white border-r flex flex-col">
                <div className="p-4 border-b flex justify-between items-center">
                    <h2 className="font-bold text-lg">{onlyInquiries ? inquiriesTitle : "Chats"}</h2>
                    <button onClick={() => { setShowNewChat(true); loadUsers(); }} aria-label="Nuevo chat">
                        <Plus />
                    </button>
                </div>

                {/* HUC-04: every chat, or only the pre-booking inquiries. */}
                <div className="px-2 pt-2 flex gap-1" role="group" aria-label="Filtrar chats">
                    {[
                        { value: false, label: INQUIRY_COPY.allChats },
                        { value: true, label: inquiriesTitle },
                    ].map(option => (
                        <button
                            key={option.label}
                            type="button"
                            aria-pressed={onlyInquiries === option.value}
                            onClick={() => setOnlyInquiries(option.value)}
                            className={`flex-1 rounded px-2 py-1 text-xs font-semibold ${
                                onlyInquiries === option.value ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                        >
                            {option.label}
                            {option.value && pendingInquiries > 0 && (
                                <span
                                    className="ml-1 rounded-full bg-amber-400 px-1.5 text-[10px] text-amber-950"
                                    aria-label={INQUIRY_COPY.pendingCount(pendingInquiries)}
                                >
                                    {pendingInquiries}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {isManager && onlyInquiries && conversations.some(isInquiry) && (
                    <p role="status" className="px-4 pt-2 text-xs font-semibold text-gray-600">
                        {pendingInquiries > 0 ? INQUIRY_COPY.pendingCount(pendingInquiries) : INQUIRY_COPY.allAnswered}
                    </p>
                )}

                <div className="p-2 border-b">
                    <div className="flex items-center bg-gray-100 rounded px-2">
                        <Search size={16} />
                        <input
                            className="bg-transparent flex-1 px-2 py-1 outline-none text-sm"
                            placeholder="Buscar chat..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {onlyInquiries && filteredConversations.length === 0 && (
                        <p className="px-4 py-6 text-sm text-gray-500">
                            {isManager ? INQUIRY_COPY.managerNoInquiries : INQUIRY_COPY.noInquiries}
                        </p>
                    )}
                    {filteredConversations.map(conv => {
                        const otherUser = (conv.users ?? []).find(u => u.id !== authUser?.id);
                        const label = inquiryLabel(conv);
                        const status = isManager && isInquiry(conv) ? conv.inquiry_status ?? null : null;
                        const waiting = status === "pending" ? waitingLabel(conv.pending_since) : null;
                        return (
                            <div
                                key={conv.id}
                                data-testid={`conversation-${conv.id}`}
                                onClick={() => openConversation(conv)}
                                className={`px-4 py-3 border-b cursor-pointer flex gap-3
                                    ${status === "pending" ? "border-l-4 border-l-amber-400" : ""}
                                    ${conv.unread_count > 0 ? "bg-blue-50" : status === "pending" ? "bg-amber-50 hover:bg-amber-100" : "hover:bg-gray-100"}`}
                            >
                                <div className="w-10 h-10 rounded-full bg-blue-500 text-white flex items-center justify-center font-bold">
                                    {otherUser?.name.charAt(0)}
                                </div>

                                <div className="flex-1 min-w-0">
                                    <p className="font-semibold truncate">
                                        {otherUser?.name} {otherUser?.lastname}
                                    </p>
                                    {label && (
                                        <p className="text-xs font-semibold text-purple-700 truncate">{label}</p>
                                    )}
                                    {status && (
                                        <p className="flex items-center gap-2 text-xs">
                                            <span
                                                className={`rounded-full px-2 py-0.5 font-semibold ${
                                                    status === "pending"
                                                        ? "bg-amber-100 text-amber-800"
                                                        : "bg-green-100 text-green-800"
                                                }`}
                                            >
                                                {status === "pending" ? INQUIRY_COPY.pending : INQUIRY_COPY.answered}
                                            </span>
                                            {waiting && <span className="text-amber-800">{waiting}</span>}
                                        </p>
                                    )}
                                    {conv.last_message && (
                                        <p className="text-sm truncate text-gray-500">
                                            {conv.last_message.sender_id === authUser?.id && "Tú: "}
                                            {conv.last_message.body ?? "📎 Archivo"}
                                        </p>
                                    )}
                                </div>

                                {conv.unread_count > 0 && (
                                    <span className="bg-blue-600 text-white text-xs px-2 py-1 rounded-full">
                                        {conv.unread_count}
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* CHAT */}
            <div className="flex-1 flex flex-col">
                {!activeConversation ? (
                    <div className="flex-1 flex items-center justify-center text-gray-400">
                        Selecciona una conversación
                    </div>
                ) : (
                    <>
                        <div className="p-4 border-b bg-white flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="font-semibold truncate m-0">
                                    {activeOtherUser ? `${activeOtherUser.name} ${activeOtherUser.lastname ?? ""}`.trim() : "Chat"}
                                </p>
                                {activeInquiryLabel && (
                                    <p className="text-xs font-semibold text-purple-700 truncate m-0">{activeInquiryLabel}</p>
                                )}
                            </div>
                            {activeConversation.store_room && (
                                <button
                                    type="button"
                                    onClick={() => navigate(`/leodega/${activeConversation.store_room?.id}`)}
                                    className="shrink-0 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                                >
                                    Ver bodega
                                </button>
                            )}
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 space-y-2">
                            {messages.map(msg => (
                                <div
                                    key={msg.id}
                                    className={`max-w-[70%] px-3 py-2 rounded-lg text-sm
                                        ${msg.sender_id === authUser?.id
                                            ? "bg-blue-500 text-white ml-auto"
                                            : "bg-gray-200"}`}
                                >
                                    {msg.file_path && msg.file_type?.startsWith("image/") && (
                                        <img
                                            src={msg.file_url ?? msg.file_path}
                                            alt=""
                                            className="rounded mb-1 max-h-60"
                                        />
                                    )}

                                    {msg.file_path && !msg.file_type?.startsWith("image/") && (
                                        <a
                                            href={msg.file_url ?? msg.file_path}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-blue-700 underline block mb-1"
                                        >
                                            📎 {msg.file_name}
                                        </a>
                                    )}

                                    {msg.body}
                                </div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>

                        {file && (
                            <div className="px-4 py-2 bg-gray-100 flex items-center gap-3 border-t">
                                {preview ? (
                                    <img src={preview} className="h-20 rounded" />
                                ) : (
                                    <span className="text-sm">📎 {file.name}</span>
                                )}
                                <button onClick={removeFile}>
                                    <X size={16} />
                                </button>
                            </div>
                        )}

                        {/* HUC-06 S2 / HUG-03 S3: outside the active period the
                            history stays visible and the field is disabled. */}
                        {chatClosedMessage && (
                            <p role="status" className="px-4 py-2 border-t bg-gray-50 text-sm text-gray-600 m-0">
                                {chatClosedMessage}
                            </p>
                        )}
                        {sendError && !chatClosedMessage && (
                            <p role="alert" className="px-4 py-2 border-t bg-red-50 text-sm text-red-700 m-0">
                                {sendError}
                            </p>
                        )}

                        <div className="p-3 border-t bg-white flex items-center gap-2">
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                disabled={chatReadOnly}
                                aria-label="Adjuntar archivo"
                                className="disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <Paperclip />
                            </button>

                            <input
                                ref={fileInputRef}
                                type="file"
                                hidden
                                onChange={handleFileChange}
                            />

                            <input
                                className="flex-1 bg-gray-100 rounded-full px-4 py-2 outline-none disabled:cursor-not-allowed disabled:opacity-60"
                                placeholder="Escribe un mensaje..."
                                aria-label="Mensaje"
                                value={messageText}
                                disabled={chatReadOnly}
                                onChange={(e) => setMessageText(e.target.value)}
                            />

                            <button
                                onClick={sendMessage}
                                aria-label="Enviar mensaje"
                                disabled={chatReadOnly}
                                className="bg-blue-600 text-white p-3 rounded-full disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <Send size={18} />
                            </button>
                        </div>
                    </>
                )}
            </div>

            {/* MODAL */}
            {showNewChat && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center">
                    <div className="bg-white w-96 rounded p-4">
                        <h3 className="font-bold mb-3">Nuevo chat</h3>
                        {users.filter(u => u.id !== authUser?.id).map(u => (
                            <div
                                key={u.id}
                                onClick={() => startConversation(u.id)}
                                className="p-2 border-b cursor-pointer hover:bg-gray-100"
                            >
                                {u.name} {u.lastname}
                            </div>
                        ))}
                        <button onClick={() => setShowNewChat(false)} className="mt-3 text-red-500">
                            Cancelar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );

    if (!tenantLayout) return chat;

    return (
        <div className="flex flex-col h-screen">
            <HeaderTendant />
            {chat}
        </div>
    );
};

export default Mensajes;
