import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import axios from "axios";
import {
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
  Database,
  CheckCircle2,
  AlertTriangle,
  LoaderCircle,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import "./Knowledge.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type KnowledgeBase = {
  _id: string;
  name: string;
  description: string;
  status: "ACTIVE" | "ARCHIVED";
  documentCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
};

type KnowledgeDocument = {
  _id: string;
  knowledgeBaseId: string;
  name: string;
  originalName: string;
  sourceType: "PDF" | "DOCX" | "TXT";
  mimeType: string;
  sizeBytes: number;
  status:
    | "UPLOADING"
    | "PROCESSING"
    | "READY"
    | "FAILED";
  extractedTextLength: number;
  chunkCount: number;
  error?: string;
  createdAt: string;
};

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";

  const units = ["B", "KB", "MB", "GB"];
  const index = Math.floor(
    Math.log(bytes) / Math.log(1024)
  );

  const safeIndex = Math.min(
    index,
    units.length - 1
  );

  return `${(
    bytes /
    Math.pow(1024, safeIndex)
  ).toFixed(safeIndex === 0 ? 0 : 1)} ${
    units[safeIndex]
  }`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function documentStatusClass(
  status: KnowledgeDocument["status"]
) {
  return `knowledge-status knowledge-status-${status.toLowerCase()}`;
}

export default function Knowledge() {
  const { token, user, logout } = useAuth();

  const [bases, setBases] = useState<KnowledgeBase[]>([]);
  const [documents, setDocuments] = useState<
    KnowledgeDocument[]
  >([]);
  const [selectedBaseId, setSelectedBaseId] =
    useState<string | null>(null);

  const [loadingBases, setLoadingBases] =
    useState(true);
  const [loadingDocuments, setLoadingDocuments] =
    useState(false);
  const [refreshing, setRefreshing] =
    useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] =
    useState("");
  const [showCreateForm, setShowCreateForm] =
    useState(false);
  const [creating, setCreating] =
    useState(false);

  const [uploading, setUploading] =
    useState(false);
  const [selectedFile, setSelectedFile] =
    useState<File | null>(null);

  const [deletingBase, setDeletingBase] =
    useState(false);
  const [deletingDocumentId, setDeletingDocumentId] =
    useState<string | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedBase = useMemo(
    () =>
      bases.find(
        (base) =>
          base._id === selectedBaseId
      ) ?? null,
    [bases, selectedBaseId]
  );

  const authHeaders = {
    Authorization: `Bearer ${token}`,
  };

  async function loadBases() {
    if (!token) return;

    try {
      setLoadingBases(true);
      setError("");

      const response = await axios.get(
        `${API}/knowledge-bases`,
        {
          headers: authHeaders,
        }
      );

      const data =
        (response.data.data ?? []) as KnowledgeBase[];

      setBases(data);

      setSelectedBaseId((current) => {
        if (
          current &&
          data.some(
            (base) => base._id === current
          )
        ) {
          return current;
        }

        return data[0]?._id ?? null;
      });
    } catch (err: any) {
      console.error(
        "Failed to load knowledge bases:",
        err
      );

      setError(
        err.response?.data?.message ||
          "Failed to load knowledge bases."
      );
    } finally {
      setLoadingBases(false);
    }
  }

  async function loadDocuments(
    knowledgeBaseId: string
  ) {
    if (!token) return;

    try {
      setLoadingDocuments(true);
      setError("");

      const response = await axios.get(
        `${API}/knowledge-bases/${knowledgeBaseId}/documents`,
        {
          headers: authHeaders,
        }
      );

      setDocuments(
        (response.data.data ??
          []) as KnowledgeDocument[]
      );
    } catch (err: any) {
      console.error(
        "Failed to load knowledge documents:",
        err
      );

      setDocuments([]);

      setError(
        err.response?.data?.message ||
          "Failed to load knowledge documents."
      );
    } finally {
      setLoadingDocuments(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadBases();
    }
  }, [token]);

  useEffect(() => {
    if (selectedBaseId) {
      loadDocuments(selectedBaseId);
    } else {
      setDocuments([]);
    }
  }, [selectedBaseId]);

  async function handleCreateBase(
    event: FormEvent
  ) {
    event.preventDefault();

    if (!token) return;

    if (!name.trim()) {
      setError(
        "Knowledge base name is required."
      );
      return;
    }

    try {
      setCreating(true);
      setError("");
      setSuccess("");

      const response = await axios.post(
        `${API}/knowledge-bases`,
        {
          name: name.trim(),
          description: description.trim(),
        },
        {
          headers: authHeaders,
        }
      );

      const created =
        response.data.data as KnowledgeBase;

      setBases((current) => [
        created,
        ...current,
      ]);

      setSelectedBaseId(created._id);

      setName("");
      setDescription("");
      setShowCreateForm(false);

      setSuccess(
        "Knowledge base created successfully."
      );
    } catch (err: any) {
      console.error(
        "Failed to create knowledge base:",
        err
      );

      setError(
        err.response?.data?.message ||
          "Failed to create knowledge base."
      );
    } finally {
      setCreating(false);
    }
  }

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file =
      event.target.files?.[0] ?? null;

    setSelectedFile(file);
    setError("");
    setSuccess("");

    if (!file) return;

    const lowerName =
      file.name.toLowerCase();

    const allowed =
      lowerName.endsWith(".pdf") ||
      lowerName.endsWith(".docx") ||
      lowerName.endsWith(".txt");

    if (!allowed) {
      setSelectedFile(null);
      setError(
        "Only PDF, DOCX and TXT files are supported."
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setSelectedFile(null);
      setError(
        "File is too large. Maximum size is 10 MB."
      );
    }
  }

  async function handleUpload() {
    if (!token || !selectedBaseId) {
      setError(
        "Create or select a knowledge base first."
      );
      return;
    }

    if (!selectedFile) {
      setError(
        "Please choose a PDF, DOCX or TXT file."
      );
      return;
    }

    try {
      setUploading(true);
      setError("");
      setSuccess("");

      const formData = new FormData();
      formData.append("file", selectedFile);

      const response = await axios.post(
        `${API}/knowledge-bases/${selectedBaseId}/documents`,
        formData,
        {
          headers: {
            ...authHeaders,
          },
        }
      );

      setSelectedFile(null);

      const input =
        document.getElementById(
          "knowledge-document-input"
        ) as HTMLInputElement | null;

      if (input) {
        input.value = "";
      }

      setSuccess(
        response.data.message ||
          "Document processed successfully."
      );

      await Promise.all([
        loadBases(),
        loadDocuments(selectedBaseId),
      ]);
    } catch (err: any) {
      console.error(
        "Failed to upload document:",
        err
      );

      setError(
        err.response?.data?.message ||
          "Failed to upload and process document."
      );

      await loadDocuments(selectedBaseId);
    } finally {
      setUploading(false);
    }
  }

  async function refreshAll() {
    setRefreshing(true);
    setError("");
    setSuccess("");

    try {
      await loadBases();

      if (selectedBaseId) {
        await loadDocuments(
          selectedBaseId
        );
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function deleteDocument(
    documentId: string
  ) {
    if (!token || !selectedBaseId) {
      return;
    }

    if (
      !window.confirm(
        "Delete this document and its chunks?"
      )
    ) {
      return;
    }

    try {
      setDeletingDocumentId(documentId);
      setError("");
      setSuccess("");

      await axios.delete(
        `${API}/knowledge-bases/${selectedBaseId}/documents/${documentId}`,
        {
          headers: authHeaders,
        }
      );

      setSuccess(
        "Knowledge document deleted."
      );

      await Promise.all([
        loadBases(),
        loadDocuments(selectedBaseId),
      ]);
    } catch (err: any) {
      console.error(
        "Failed to delete document:",
        err
      );

      setError(
        err.response?.data?.message ||
          "Failed to delete document."
      );
    } finally {
      setDeletingDocumentId(null);
    }
  }

  async function deleteBase() {
    if (!token || !selectedBaseId) {
      return;
    }

    if (
      !window.confirm(
        `Delete "${selectedBase?.name}" and all of its documents?`
      )
    ) {
      return;
    }

    try {
      setDeletingBase(true);
      setError("");
      setSuccess("");

      await axios.delete(
        `${API}/knowledge-bases/${selectedBaseId}`,
        {
          headers: authHeaders,
        }
      );

      setSuccess(
        "Knowledge base deleted."
      );

      setSelectedBaseId(null);
      setDocuments([]);

      await loadBases();
    } catch (err: any) {
      console.error(
        "Failed to delete knowledge base:",
        err
      );

      setError(
        err.response?.data?.message ||
          "Failed to delete knowledge base."
      );
    } finally {
      setDeletingBase(false);
    }
  }

  return (
    <div className="app knowledge-app">
      <aside className="sidebar">
        <div className="brand">
          ⚡ AgentForge
        </div>

        <nav>
          <Link to="/">Dashboard</Link>
          <Link to="/agents">Agents</Link>
          <Link to="/tools">Tools</Link>
          <Link to="/workflows">Workflows</Link>
          <Link
            className="active"
            to="/knowledge"
          >
            Knowledge
          </Link>
          <Link to="/executions">
            Executions
          </Link>
          <Link to="/approvals">
            Approvals
          </Link>
          <Link to="/audit-logs">
            Audit Logs
          </Link>
          <Link to="/evaluations">
            Evaluations
          </Link>
          <Link to="/settings">
            Settings
          </Link>
        </nav>

        <div className="sidebar-user">
          <strong>{user?.name}</strong>
          <span>{user?.email}</span>
          <span>{user?.role}</span>

          <button onClick={logout}>
            Logout
          </button>
        </div>
      </aside>

      <main className="main knowledge-main">
        <header className="knowledge-header">
          <div>
            <p className="eyebrow">
              KNOWLEDGE &amp; RAG
            </p>

            <h1>Knowledge Base</h1>

            <p className="muted">
              Upload company documents, extract
              their content and prepare searchable
              chunks for AI agents.
            </p>
          </div>

          <button
            type="button"
            className="knowledge-secondary-button"
            onClick={refreshAll}
            disabled={refreshing}
          >
            <RefreshCw
              size={16}
              className={
                refreshing
                  ? "knowledge-spin"
                  : ""
              }
            />
            {refreshing
              ? "Refreshing"
              : "Refresh"}
          </button>
        </header>

        {error && (
          <div className="knowledge-alert knowledge-alert-error">
            <AlertTriangle size={17} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="knowledge-alert knowledge-alert-success">
            <CheckCircle2 size={17} />
            <span>{success}</span>
          </div>
        )}

        <section className="knowledge-stats">
          <div className="knowledge-stat-card">
            <FolderOpen size={19} />
            <span>Knowledge bases</span>
            <strong>{bases.length}</strong>
          </div>

          <div className="knowledge-stat-card">
            <FileText size={19} />
            <span>Documents</span>
            <strong>
              {bases.reduce(
                (total, base) =>
                  total +
                  (base.documentCount || 0),
                0
              )}
            </strong>
          </div>

          <div className="knowledge-stat-card">
            <Database size={19} />
            <span>Chunks</span>
            <strong>
              {bases.reduce(
                (total, base) =>
                  total +
                  (base.chunkCount || 0),
                0
              )}
            </strong>
          </div>

          <div className="knowledge-stat-card">
            <CheckCircle2 size={19} />
            <span>Ready documents</span>
            <strong>
              {documents.filter(
                (doc) =>
                  doc.status === "READY"
              ).length}
            </strong>
          </div>
        </section>

        <section className="knowledge-layout">
          <div className="knowledge-bases-panel">
            <div className="knowledge-panel-head">
              <div>
                <span className="knowledge-kicker">
                  COLLECTIONS
                </span>
                <h2>Knowledge bases</h2>
                <p>
                  Organize information into
                  separate searchable collections.
                </p>
              </div>

              <button
                type="button"
                className="knowledge-primary-button"
                onClick={() =>
                  setShowCreateForm(
                    (value) => !value
                  )
                }
              >
                <Plus size={16} />
                Create
              </button>
            </div>

            {showCreateForm && (
              <form
                className="knowledge-create-form"
                onSubmit={
                  handleCreateBase
                }
              >
                <label>
                  Name
                  <input
                    value={name}
                    onChange={(event) =>
                      setName(
                        event.target.value
                      )
                    }
                    placeholder="e.g. Customer Support Docs"
                    maxLength={120}
                  />
                </label>

                <label>
                  Description
                  <textarea
                    value={description}
                    onChange={(event) =>
                      setDescription(
                        event.target.value
                      )
                    }
                    placeholder="What information belongs here?"
                    maxLength={500}
                    rows={3}
                  />
                </label>

                <div className="knowledge-form-actions">
                  <button
                    type="button"
                    className="knowledge-secondary-button"
                    onClick={() =>
                      setShowCreateForm(false)
                    }
                    disabled={creating}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="knowledge-primary-button"
                    disabled={creating}
                  >
                    {creating ? (
                      <LoaderCircle
                        size={16}
                        className="knowledge-spin"
                      />
                    ) : (
                      <Plus size={16} />
                    )}
                    {creating
                      ? "Creating..."
                      : "Create knowledge base"}
                  </button>
                </div>
              </form>
            )}

            {loadingBases ? (
              <div className="knowledge-empty">
                <RefreshCw
                  size={22}
                  className="knowledge-spin"
                />
                <h3>
                  Loading knowledge bases
                </h3>
              </div>
            ) : bases.length === 0 ? (
              <div className="knowledge-empty">
                <div className="knowledge-empty-icon">
                  <FolderOpen size={25} />
                </div>

                <h3>
                  No knowledge bases yet
                </h3>

                <p>
                  Create your first collection
                  for company documents.
                </p>
              </div>
            ) : (
              <div className="knowledge-base-list">
                {bases.map((base) => {
                  const selected =
                    base._id ===
                    selectedBaseId;

                  return (
                    <button
                      type="button"
                      key={base._id}
                      className={`knowledge-base-card ${
                        selected
                          ? "knowledge-base-card-selected"
                          : ""
                      }`}
                      onClick={() =>
                        setSelectedBaseId(
                          base._id
                        )
                      }
                    >
                      <div className="knowledge-base-icon">
                        <FolderOpen size={18} />
                      </div>

                      <div className="knowledge-base-copy">
                        <strong>{base.name}</strong>

                        <span>
                          {base.description ||
                            "No description"}
                        </span>

                        <small>
                          {base.documentCount}{" "}
                          documents ·{" "}
                          {base.chunkCount} chunks
                        </small>
                      </div>

                      <span
                        className={`knowledge-base-status ${
                          base.status.toLowerCase()
                        }`}
                      >
                        {base.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="knowledge-documents-panel">
            {!selectedBase ? (
              <div className="knowledge-empty knowledge-empty-large">
                <div className="knowledge-empty-icon">
                  <Database size={27} />
                </div>

                <h2>
                  Select a knowledge base
                </h2>

                <p>
                  Choose a collection on the left
                  to upload and manage documents.
                </p>
              </div>
            ) : (
              <>
                <div className="knowledge-panel-head">
                  <div>
                    <span className="knowledge-kicker">
                      DOCUMENT INGESTION
                    </span>

                    <h2>
                      {selectedBase.name}
                    </h2>

                    <p>
                      Upload PDF, DOCX or TXT
                      documents. Files are extracted,
                      normalized and chunked on the
                      server.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="knowledge-danger-button"
                    onClick={deleteBase}
                    disabled={deletingBase}
                  >
                    <Trash2 size={15} />
                    {deletingBase
                      ? "Deleting..."
                      : "Delete base"}
                  </button>
                </div>

                <div className="knowledge-upload-card">
                  <div className="knowledge-upload-icon">
                    <UploadCloud size={25} />
                  </div>

                  <div className="knowledge-upload-copy">
                    <h3>
                      Upload a knowledge document
                    </h3>

                    <p>
                      Maximum 10 MB per file.
                      Supported formats: PDF, DOCX,
                      TXT.
                    </p>

                    <input
                      id="knowledge-document-input"
                      type="file"
                      accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                      onChange={
                        handleFileChange
                      }
                      disabled={uploading}
                    />

                    {selectedFile && (
                      <div className="knowledge-selected-file">
                        <FileText size={15} />
                        <span>
                          {selectedFile.name}
                        </span>
                        <small>
                          {formatBytes(
                            selectedFile.size
                          )}
                        </small>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="knowledge-primary-button"
                    onClick={handleUpload}
                    disabled={
                      uploading ||
                      !selectedFile
                    }
                  >
                    {uploading ? (
                      <LoaderCircle
                        size={16}
                        className="knowledge-spin"
                      />
                    ) : (
                      <UploadCloud size={16} />
                    )}

                    {uploading
                      ? "Processing..."
                      : "Upload & process"}
                  </button>
                </div>

                <div className="knowledge-documents-head">
                  <div>
                    <span className="knowledge-kicker">
                      DOCUMENTS
                    </span>
                    <h3>
                      {documents.length}{" "}
                      document
                      {documents.length === 1
                        ? ""
                        : "s"}
                    </h3>
                  </div>
                </div>

                {loadingDocuments ? (
                  <div className="knowledge-empty">
                    <RefreshCw
                      size={22}
                      className="knowledge-spin"
                    />
                    <h3>
                      Loading documents
                    </h3>
                  </div>
                ) : documents.length ===
                  0 ? (
                  <div className="knowledge-empty">
                    <div className="knowledge-empty-icon">
                      <FileText size={24} />
                    </div>

                    <h3>
                      No documents yet
                    </h3>

                    <p>
                      Upload your first document
                      above.
                    </p>
                  </div>
                ) : (
                  <div className="knowledge-document-list">
                    {documents.map(
                      (document) => (
                        <div
                          className="knowledge-document-row"
                          key={document._id}
                        >
                          <div className="knowledge-document-icon">
                            <FileText size={18} />
                          </div>

                          <div className="knowledge-document-copy">
                            <strong>
                              {document.originalName}
                            </strong>

                            <span>
                              {document.sourceType}{" "}
                              ·{" "}
                              {formatBytes(
                                document.sizeBytes
                              )}
                              {" · "}
                              {document.extractedTextLength.toLocaleString(
                                "en-IN"
                              )}{" "}
                              characters
                            </span>

                            <small>
                              {document.status ===
                              "READY"
                                ? `${document.chunkCount} chunks · Processed ${formatDate(
                                    document.createdAt
                                  )}`
                                : document.error ||
                                  `Status: ${document.status}`}
                            </small>
                          </div>

                          <span
                            className={documentStatusClass(
                              document.status
                            )}
                          >
                            {document.status ===
                              "PROCESSING" && (
                              <LoaderCircle
                                size={12}
                                className="knowledge-spin"
                              />
                            )}

                            {document.status}
                          </span>

                          <button
                            type="button"
                            className="knowledge-icon-button"
                            title="Delete document"
                            onClick={() =>
                              deleteDocument(
                                document._id
                              )
                            }
                            disabled={
                              deletingDocumentId ===
                              document._id
                            }
                          >
                            {deletingDocumentId ===
                            document._id ? (
                              <LoaderCircle
                                size={16}
                                className="knowledge-spin"
                              />
                            ) : (
                              <Trash2 size={16} />
                            )}
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
