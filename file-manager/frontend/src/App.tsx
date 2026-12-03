import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Copy,
  Download,
  File,
  FileImage,
  FileJson,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Grid2X2,
  HardDrive,
  Home,
  Image,
  LayoutList,
  LoaderCircle,
  LockKeyhole,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ApiError,
  clearToken,
  formatDate,
  formatSize,
  downloadFile,
  getToken,
  request,
  setToken,
  type FileEntry,
  type Listing,
} from './api';

type ViewMode = 'list' | 'grid';
type SortKey = 'name' | 'modified' | 'type' | 'size';
type NewFileKind = 'text' | 'markdown' | 'yaml' | 'json' | 'png';

const fileKinds: { id: NewFileKind; label: string; extension: string; mime: string }[] = [
  { id: 'text', label: 'Text file', extension: '.txt', mime: 'text/plain' },
  { id: 'markdown', label: 'Markdown', extension: '.md', mime: 'text/markdown' },
  { id: 'yaml', label: 'YAML', extension: '.yaml', mime: 'application/yaml' },
  { id: 'json', label: 'JSON', extension: '.json', mime: 'application/json' },
  { id: 'png', label: 'PNG image', extension: '.png', mime: 'image/png' },
];

function parentPath(path: string) {
  const parts = path.split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}

function kindFor(entry: FileEntry) {
  if (entry.is_dir) return 'Folder';
  const extension = entry.name.split('.').pop()?.toLowerCase();
  if (extension === 'md' || extension === 'markdown') return 'Markdown';
  if (extension === 'yaml' || extension === 'yml') return 'YAML';
  if (extension === 'json') return 'JSON';
  if (extension === 'png' || extension === 'jpg' || extension === 'jpeg' || extension === 'gif') {
    return 'Image';
  }
  return extension ? `${extension.toUpperCase()} file` : 'File';
}

function FileIcon({ entry, large = false }: { entry: FileEntry; large?: boolean }) {
  const extension = entry.name.split('.').pop()?.toLowerCase();
  const className = `entry-icon ${large ? 'entry-icon-large' : ''}`;
  if (entry.is_dir) return <Folder className={`${className} folder-icon`} fill="currentColor" />;
  if (['png', 'jpg', 'jpeg', 'gif'].includes(extension ?? '')) {
    return <FileImage className={`${className} image-icon`} />;
  }
  if (extension === 'json' || extension === 'yaml' || extension === 'yml') {
    return <FileJson className={`${className} data-icon`} />;
  }
  if (['md', 'txt', 'log'].includes(extension ?? '')) {
    return <FileText className={`${className} text-icon`} />;
  }
  return <File className={`${className} generic-icon`} />;
}

function App() {
  const [path, setPath] = useState('');
  const [pathDraft, setPathDraft] = useState('');
  const [listing, setListing] = useState<Listing | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>('list');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [ascending, setAscending] = useState(true);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [needsAuth, setNeedsAuth] = useState(!getToken());
  const [tokenDraft, setTokenDraft] = useState('');
  const [createFileOpen, setCreateFileOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [fileKind, setFileKind] = useState<NewFileKind>('text');
  const [fileContent, setFileContent] = useState('');
  const [imageContent, setImageContent] = useState<Blob | null>(null);
  const [saving, setSaving] = useState(false);
  const [pathEditing, setPathEditing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dropDepth = useRef(0);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  }, []);

  const loadFavorites = useCallback(async () => {
    const data = await request<{ favorites: string[] }>('/api/favorites');
    setFavorites(data.favorites);
  }, []);

  const loadDirectory = useCallback(
    async (nextPath: string) => {
      setLoading(true);
      setError('');
      try {
        const [data] = await Promise.all([
          request<Listing>(`/api/files?path=${encodeURIComponent(nextPath)}`),
          loadFavorites(),
        ]);
        setListing(data);
        setPath(data.path);
        setPathDraft(data.path);
        setSelected(null);
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 401) {
          setNeedsAuth(true);
          setListing(null);
        } else {
          setError(reason instanceof Error ? reason.message : 'Unable to load this directory.');
        }
      } finally {
        setLoading(false);
      }
    },
    [loadFavorites],
  );

  useEffect(() => {
    if (!needsAuth) void loadDirectory('');
  }, [needsAuth, loadDirectory]);

  const visibleEntries = useMemo(() => {
    const entries = (listing?.entries ?? []).filter((entry) =>
      entry.name.toLowerCase().includes(query.toLowerCase()),
    );
    return entries.sort((a, b) => {
      let result = 0;
      if (sortKey === 'name') {
        result = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      } else if (sortKey === 'modified') {
        result = (a.modified ?? '').localeCompare(b.modified ?? '');
      } else if (sortKey === 'type') {
        result = kindFor(a).localeCompare(kindFor(b));
      } else {
        result = a.size - b.size;
      }
      if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
      return ascending ? result : -result;
    });
  }, [listing, query, sortKey, ascending]);

  const selectedEntry = listing?.entries.find((entry) => entry.path === selected) ?? null;
  const pathParts = path.split('/').filter(Boolean);

  const navigate = (nextPath: string) => {
    setQuery('');
    void loadDirectory(nextPath);
  };

  const sortBy = (key: SortKey) => {
    if (sortKey === key) setAscending((current) => !current);
    else {
      setSortKey(key);
      setAscending(true);
    }
  };

  const copyPath = async (entry: FileEntry) => {
    try {
      await navigator.clipboard.writeText(entry.full_path);
      notify('Path copied to clipboard');
    } catch {
      setError('Clipboard access is unavailable. Use a secure connection or copy the path manually.');
    }
  };

  const copyCurrentPath = async () => {
    if (!listing) return;
    try {
      await navigator.clipboard.writeText(listing.full_path);
      notify('Path copied to clipboard');
    } catch {
      setError('Clipboard access is unavailable. Use a secure connection or copy the path manually.');
    }
  };

  const toggleFavorite = async (entry: FileEntry) => {
    if (!entry.is_dir) return;
    try {
      if (favorites.includes(entry.path)) {
        await request(`/api/favorites?path=${encodeURIComponent(entry.path)}`, { method: 'DELETE' });
      } else {
        await request('/api/favorites', {
          method: 'POST',
          body: JSON.stringify({ path: entry.path }),
        });
      }
      await loadFavorites();
      notify(favorites.includes(entry.path) ? 'Removed from Favorites' : 'Added to Favorites');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update Favorites.');
    }
  };

  const addCurrentFavorite = async () => {
    if (!path || favorites.includes(path)) return;
    try {
      await request('/api/favorites', { method: 'POST', body: JSON.stringify({ path }) });
      await loadFavorites();
      notify('Added to Favorites');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update Favorites.');
    }
  };

  const downloadSelected = async () => {
    if (!selectedEntry || selectedEntry.is_dir) return;
    try {
      const blob = await downloadFile(selectedEntry.path);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = selectedEntry.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Download failed.');
    }
  };

  const uploadFiles = async (files: FileList | File[]) => {
    if (!files.length) return;
    setUploading(true);
    setError('');
    try {
      const body = new FormData();
      body.append('path', path);
      Array.from(files).forEach((file) => body.append('files', file, file.name));
      await request('/api/uploads', { method: 'POST', body });
      notify(`${files.length} ${files.length === 1 ? 'file' : 'files'} uploaded`);
      await loadDirectory(path);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) void uploadFiles(event.target.files);
  };

  const onDragEnter = (event: DragEvent) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    dropDepth.current += 1;
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent) => {
    event.preventDefault();
    dropDepth.current -= 1;
    if (dropDepth.current <= 0) {
      dropDepth.current = 0;
      setDragging(false);
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    dropDepth.current = 0;
    setDragging(false);
    if (event.dataTransfer.files.length) void uploadFiles(event.dataTransfer.files);
  };

  const openNewFile = () => {
    setFileKind('text');
    setFileContent('');
    setImageContent(null);
    setNewName('untitled.txt');
    setCreateFileOpen(true);
  };

  const selectFileKind = (kind: NewFileKind) => {
    const previousExtension = fileKinds.find((item) => item.id === fileKind)!.extension;
    const nextExtension = fileKinds.find((item) => item.id === kind)!.extension;
    setFileKind(kind);
    setImageContent(null);
    setNewName((current) =>
      current.toLowerCase().endsWith(previousExtension)
        ? `${current.slice(0, -previousExtension.length)}${nextExtension}`
        : current,
    );
  };

  const setPastedImage = (blob: Blob) => {
    selectFileKind('png');
    setImageContent(blob);
    notify('PNG image ready to create');
  };

  const readClipboard = async () => {
    try {
      if (navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((type) => type === 'image/png');
          if (imageType) {
            setPastedImage(await item.getType(imageType));
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (fileKind === 'png') selectFileKind('text');
      setFileContent(text);
      notify('Clipboard text pasted');
    } catch {
      setError('Clipboard access was denied. Paste directly into the content area instead.');
    }
  };

  const onPasteContent = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const image = Array.from(event.clipboardData.items).find((item) => item.type === 'image/png');
    if (image) {
      event.preventDefault();
      const blob = image.getAsFile();
      if (blob) setPastedImage(blob);
    }
  };

  const blobToBase64 = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string') reject(new Error('Could not read the PNG data.'));
        else resolve(result.slice(result.indexOf(',') + 1));
      };
      reader.onerror = () => reject(new Error('Could not read the PNG data.'));
      reader.readAsDataURL(blob);
    });

  const createFile = async (event: FormEvent) => {
    event.preventDefault();
    const kind = fileKinds.find((item) => item.id === fileKind)!;
    const baseName = newName.trim() || `untitled${kind.extension}`;
    const name = baseName.toLowerCase().endsWith(kind.extension) ? baseName : `${baseName}${kind.extension}`;
    setSaving(true);
    try {
      const content = fileKind === 'png' ? await blobToBase64(imageContent ?? new Blob([], { type: kind.mime })) : fileContent;
      await request('/api/files', {
        method: 'POST',
        body: JSON.stringify({
          path,
          name,
          content,
          encoding: fileKind === 'png' ? 'base64' : 'text',
        }),
      });
      setCreateFileOpen(false);
      notify(`${name} created`);
      await loadDirectory(path);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create file.');
    } finally {
      setSaving(false);
    }
  };

  const createFolder = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await request('/api/directories', {
        method: 'POST',
        body: JSON.stringify({ path, name: newName.trim() }),
      });
      setCreateFolderOpen(false);
      notify('Folder created');
      await loadDirectory(path);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create folder.');
    } finally {
      setSaving(false);
    }
  };

  const submitPath = (event: FormEvent) => {
    event.preventDefault();
    navigate(pathDraft.replace(/^\/+|\/+$/g, ''));
    setPathEditing(false);
  };

  const onEntryKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, entry: FileEntry) => {
    if (event.key === 'Enter' && entry.is_dir) navigate(entry.path);
    if (event.key === 'Enter' && !entry.is_dir) setSelected(entry.path);
  };

  const authenticate = (event: FormEvent) => {
    event.preventDefault();
    if (!tokenDraft.trim()) return;
    setToken(tokenDraft.trim());
    setNeedsAuth(false);
  };

  const signOut = () => {
    clearToken();
    setNeedsAuth(true);
    setTokenDraft('');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Folder size={20} fill="currentColor" /></div>
          <div><strong>Remote Files</strong><span>Ubuntu file manager</span></div>
        </div>
        <div className="topbar-center"><ShieldCheck size={15} /> Private connection</div>
        <div className="topbar-right">
          <button className="icon-button" title="Refresh" onClick={() => void loadDirectory(path)}><RefreshCw size={17} /></button>
          <span className="user-avatar">U</span>
          <button className="profile-button" onClick={signOut}>Disconnect</button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-label">QUICK ACCESS</div>
          <button aria-label="Home" className={`side-link ${path === '' ? 'active' : ''}`} onClick={() => navigate('')}>
            <Home size={17} /><span>Home</span>
          </button>
          <button aria-label="All files" className="side-link" onClick={() => navigate('')}>
            <HardDrive size={17} /><span>All files</span>
          </button>
          <div className="sidebar-section-heading">
            <span>Favorites</span>
            <button className="mini-icon-button" title={path ? 'Add current folder to Favorites' : 'Home is already the root'} disabled={!path || favorites.includes(path)} onClick={() => void addCurrentFavorite()}>
              <Plus size={15} />
            </button>
          </div>
          <div className="favorite-list">
            {favorites.length ? favorites.map((favorite) => (
              <button key={favorite} aria-label={`Favorite ${favorite.split('/').filter(Boolean).at(-1) ?? 'Home'}`} className={`side-link favorite-link ${favorite === path ? 'active' : ''}`} title={favorite || 'Home'} onClick={() => navigate(favorite)}>
                <Star size={15} fill="currentColor" /><span>{favorite.split('/').filter(Boolean).at(-1) ?? 'Home'}</span>
                <small>{favorite || '/'}</small>
              </button>
            )) : <p className="empty-favorites">Folders you star will appear here.</p>}
          </div>
          <div className="sidebar-bottom">
            <div className="status-indicator"><span className="status-dot" /> Connected securely</div>
            <div className="server-label">Root access is restricted</div>
          </div>
        </aside>

        <main className="main-panel">
          <div className="location-bar">
            <div className="history-buttons">
              <button className="icon-button subtle" title="Parent folder" disabled={!path} onClick={() => navigate(parentPath(path))}><ArrowLeft size={17} /></button>
              <button className="icon-button subtle" title="Parent folder" disabled={!path} onClick={() => navigate(parentPath(path))}><ArrowUp size={17} /></button>
            </div>
            <form className={`breadcrumb ${pathEditing ? 'editing' : ''}`} onSubmit={submitPath}>
              {pathEditing ? (
                <>
                  <span className="path-root"><HardDrive size={15} /></span>
                  <input autoFocus aria-label="Directory path" value={pathDraft} onChange={(event) => setPathDraft(event.target.value)} onBlur={() => setPathEditing(false)} />
                </>
              ) : (
                <>
                  <button type="button" className="crumb-home" onClick={() => navigate('')}><Home size={15} /></button>
                  <ChevronRight className="crumb-separator" size={14} />
                  {pathParts.length ? pathParts.map((part, index) => (
                    <span className="crumb-part" key={`${part}-${index}`}>
                      <button type="button" onClick={() => navigate(pathParts.slice(0, index + 1).join('/'))}>{part}</button>
                      {index < pathParts.length - 1 && <ChevronRight className="crumb-separator" size={14} />}
                    </span>
                  )) : <span className="crumb-current">Home</span>}
                </>
              )}
            </form>
            <button className="location-action" title="Edit path" onClick={() => { setPathDraft(path); setPathEditing(true); }}><MoreHorizontal size={19} /></button>
            <label className="search-box">
              <Search size={16} />
              <input aria-label="Search current folder" placeholder="Search in this folder" value={query} onChange={(event) => setQuery(event.target.value)} />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={14} /></button>}
            </label>
          </div>

          <div className="toolbar">
            <div className="toolbar-group">
              <button className="toolbar-button primary" onClick={openNewFile}><FilePlus2 size={17} /><span>New file</span><ChevronDown size={14} /></button>
              <button aria-label="New folder" title="New folder" className="toolbar-button" onClick={() => { setNewName(''); setCreateFolderOpen(true); }}><FolderPlus size={17} /><span>New folder</span></button>
              <span className="toolbar-divider" />
              <button aria-label={uploading ? 'Uploading' : 'Upload'} title={uploading ? 'Uploading' : 'Upload'} className="toolbar-button" onClick={() => fileInput.current?.click()} disabled={uploading}>
                {uploading ? <LoaderCircle className="spin" size={17} /> : <Upload size={17} />}<span>{uploading ? 'Uploading…' : 'Upload'}</span>
              </button>
              <input ref={fileInput} className="hidden-input" type="file" multiple onChange={onFileInput} />
            </div>
            <div className="toolbar-group toolbar-right">
              {selectedEntry && <button className="toolbar-button" onClick={() => void copyPath(selectedEntry)}><Copy size={16} /><span>Copy path</span></button>}
              {selectedEntry && !selectedEntry.is_dir && <button className="toolbar-button" onClick={() => void downloadSelected()}><Download size={16} /><span>Download</span></button>}
              <button className={`toolbar-button ${selectedEntry?.is_dir && favorites.includes(selectedEntry.path) ? 'selected-tool' : ''}`} disabled={!selectedEntry?.is_dir} onClick={() => selectedEntry && void toggleFavorite(selectedEntry)}>
                <Star size={16} fill={selectedEntry?.is_dir && favorites.includes(selectedEntry.path) ? 'currentColor' : 'none'} /><span>Favorite</span>
              </button>
              <span className="toolbar-divider" />
              <div className="view-switch" aria-label="Choose view">
                <button aria-label="List view" className={view === 'list' ? 'chosen' : ''} onClick={() => setView('list')}><LayoutList size={16} /></button>
                <button aria-label="Grid view" className={view === 'grid' ? 'chosen' : ''} onClick={() => setView('grid')}><Grid2X2 size={16} /></button>
              </div>
            </div>
          </div>

          <div className="content-heading">
            <div>
              <h1>{pathParts.at(-1) ?? 'Home'}</h1>
              <p>{listing ? `${visibleEntries.length} ${visibleEntries.length === 1 ? 'item' : 'items'}` : 'Browse your files'}</p>
            </div>
            <div className="path-caption"><span className="status-dot" /> {listing?.full_path ?? 'Home directory'}</div>
          </div>

          {error && <div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}

          <section
            className={`file-area ${view === 'grid' ? 'grid-mode' : ''} ${dragging ? 'is-dragging' : ''}`}
            onDragEnter={onDragEnter}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            {dragging && <div className="drop-overlay"><div className="drop-card"><Upload size={27} /><strong>Drop files to upload</strong><span>Files will be added to this folder</span></div></div>}
            {loading ? (
              <div className="loading-state"><LoaderCircle className="spin" size={25} /><span>Loading your files…</span></div>
            ) : error && !listing ? (
              <div className="empty-state"><div className="empty-icon"><HardDrive size={25} /></div><h2>Folder unavailable</h2><p>{error}</p><button className="toolbar-button" onClick={() => void loadDirectory(path)}><RefreshCw size={16} /> Try again</button></div>
            ) : visibleEntries.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">{query ? <Search size={24} /> : <Folder size={25} />}</div>
                <h2>{query ? 'No matching files' : 'This folder is empty'}</h2>
                <p>{query ? 'Try another search term.' : 'Drop files here or create something new.'}</p>
                {!query && <div className="empty-actions"><button className="toolbar-button primary" onClick={openNewFile}><FilePlus2 size={16} /> New file</button><button className="toolbar-button" onClick={() => fileInput.current?.click()}><Upload size={16} /> Upload files</button></div>}
              </div>
            ) : view === 'list' ? (
              <table className="file-table">
                <thead><tr>
                  <th><button onClick={() => sortBy('name')}>Name {sortKey === 'name' && <ArrowDown className={ascending ? 'sort-up' : ''} size={13} />}</button></th>
                  <th><button onClick={() => sortBy('modified')}>Date modified {sortKey === 'modified' && <ArrowDown className={ascending ? 'sort-up' : ''} size={13} />}</button></th>
                  <th><button onClick={() => sortBy('type')}>Type {sortKey === 'type' && <ArrowDown className={ascending ? 'sort-up' : ''} size={13} />}</button></th>
                  <th className="size-column"><button onClick={() => sortBy('size')}>Size {sortKey === 'size' && <ArrowDown className={ascending ? 'sort-up' : ''} size={13} />}</button></th>
                </tr></thead>
                <tbody>
                  {visibleEntries.map((entry) => (
                    <tr key={entry.path} className={selected === entry.path ? 'selected-row' : ''} tabIndex={0} onClick={() => setSelected(entry.path)} onDoubleClick={() => entry.is_dir && navigate(entry.path)} onKeyDown={(event) => onEntryKeyDown(event, entry)}>
                      <td><div className="name-cell"><FileIcon entry={entry} /><span>{entry.name}</span>{entry.is_dir && favorites.includes(entry.path) && <Star className="favorite-star" size={13} fill="currentColor" />}</div></td>
                      <td className="muted-cell">{formatDate(entry.modified)}</td>
                      <td className="muted-cell">{kindFor(entry)}</td>
                      <td className="size-cell">{entry.is_dir ? '—' : formatSize(entry.size)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="file-grid">
                {visibleEntries.map((entry) => (
                  <button key={entry.path} className={`grid-card ${selected === entry.path ? 'selected-card' : ''}`} onClick={() => setSelected(entry.path)} onDoubleClick={() => entry.is_dir && navigate(entry.path)}>
                    <div className="grid-card-top"><FileIcon entry={entry} large />{entry.is_dir && favorites.includes(entry.path) && <Star className="favorite-star" size={14} fill="currentColor" />}</div>
                    <strong title={entry.name}>{entry.name}</strong>
                    <span>{entry.is_dir ? 'Folder' : formatSize(entry.size)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <footer className="bottom-bar">
            <span>{selectedEntry ? `${selectedEntry.name} selected` : `${visibleEntries.length} items`}</span>
            <span><LockKeyhole size={13} /> Paths are limited to the configured root</span>
            <button onClick={() => void copyCurrentPath()} disabled={!listing}><Copy size={13} /> Copy current path</button>
          </footer>
        </main>
      </div>

      {createFileOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateFileOpen(false); }}>
          <form className="modal-card" onSubmit={(event) => void createFile(event)}>
            <div className="modal-heading"><div><div className="modal-icon"><FilePlus2 size={19} /></div></div><div><h2>Create a new file</h2><p>Save clipboard content in the current folder.</p></div><button type="button" className="icon-button" onClick={() => setCreateFileOpen(false)}><X size={18} /></button></div>
            <label className="field-label">File type
              <select value={fileKind} onChange={(event) => selectFileKind(event.target.value as NewFileKind)}>
                {fileKinds.map((kind) => <option key={kind.id} value={kind.id}>{kind.label} ({kind.extension})</option>)}
              </select>
            </label>
            <label className="field-label">File name
              <input required value={newName} placeholder={`untitled${fileKinds.find((kind) => kind.id === fileKind)?.extension}`} onChange={(event) => setNewName(event.target.value)} />
            </label>
            {fileKind === 'png' ? (
              <div className="clipboard-image-box">
                {imageContent ? <div className="image-ready"><Image size={20} /><span>PNG clipboard image ready · {formatSize(imageContent.size)}</span><button type="button" onClick={() => setImageContent(null)}><X size={15} /></button></div> : <div><Image size={24} /><span>Paste a PNG image from your clipboard</span></div>}
              </div>
            ) : (
              <label className="field-label">Content
                <textarea value={fileContent} onChange={(event) => setFileContent(event.target.value)} onPaste={onPasteContent} placeholder="Paste or type your content here…" rows={6} />
              </label>
            )}
            <button type="button" className="clipboard-button" onClick={() => void readClipboard()}><Clipboard size={16} /> Paste from clipboard</button>
            <div className="modal-actions"><button type="button" className="toolbar-button" onClick={() => setCreateFileOpen(false)}>Cancel</button><button className="toolbar-button primary" disabled={saving || (fileKind === 'png' && !imageContent)}>{saving ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Create file</button></div>
          </form>
        </div>
      )}

      {createFolderOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateFolderOpen(false); }}>
          <form className="modal-card compact-modal" onSubmit={(event) => void createFolder(event)}>
            <div className="modal-heading"><div className="modal-icon"><FolderPlus size={19} /></div><div><h2>Create a folder</h2><p>Choose a name for your new folder.</p></div><button type="button" className="icon-button" onClick={() => setCreateFolderOpen(false)}><X size={18} /></button></div>
            <label className="field-label">Folder name<input required autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="New folder" /></label>
            <div className="modal-actions"><button type="button" className="toolbar-button" onClick={() => setCreateFolderOpen(false)}>Cancel</button><button className="toolbar-button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <FolderPlus size={16} />} Create folder</button></div>
          </form>
        </div>
      )}

      {needsAuth && (
        <div className="auth-overlay">
          <form className="auth-card" onSubmit={authenticate}>
            <div className="auth-mark"><LockKeyhole size={23} /></div>
            <span className="eyebrow">SECURE WORKSPACE</span>
            <h1>Connect to your files</h1>
            <p>Enter the access token configured for your Remote Files server.</p>
            <label className="field-label">Access token<input type="password" autoFocus autoComplete="current-password" value={tokenDraft} onChange={(event) => setTokenDraft(event.target.value)} placeholder="Paste your server token" /></label>
            <button className="toolbar-button primary auth-submit" disabled={!tokenDraft.trim()}>Connect securely <ArrowRight size={16} /></button>
            <div className="auth-note"><ShieldCheck size={15} /> Token is only stored for this browser tab.</div>
          </form>
        </div>
      )}

      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  );
}

export default App;
