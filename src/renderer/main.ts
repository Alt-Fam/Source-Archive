import './styles.css';
import { APP_NAME, type AppView, type RuntimeInfo } from '../shared/app-info';
import type {
  CreatePdfSourceInput,
  CreateUrlSourceInput,
  PickedPdfFile,
  SourceRecord,
  TagRecord,
  UpdateSourceMetadataFormInput
} from '../shared/source';

const appElement = document.querySelector<HTMLDivElement>('#app');

if (!appElement) {
  throw new Error('App root element was not found.');
}

const rootElement = appElement;

type AddMode = 'pdf' | 'url';

type AddSharedFields = {
  note: string;
  tagInput: string;
  tags: string[];
  title: string;
};

type AddPdfState = AddSharedFields & {
  errorMessage: string | null;
  isSaving: boolean;
  pdfFile: PickedPdfFile | null;
  successMessage: string | null;
};

type AddUrlState = AddSharedFields & {
  errorMessage: string | null;
  isSaving: boolean;
  successMessage: string | null;
  url: string;
};

type BrowseState = {
  errorMessage: string | null;
  isLoading: boolean;
  items: SourceRecord[];
  knownTags: TagRecord[];
  selectedTags: string[];
  successMessage: string | null;
};

type BrowseEditState = {
  errorMessage: string | null;
  id: number | null;
  isSaving: boolean;
  note: string;
  successMessage: string | null;
  tagInput: string;
  tags: string[];
  title: string;
};

const viewContent: Record<AppView, { eyebrow: string; title: string; body: string }> = {
  home: {
    eyebrow: 'Source Archive V1',
    title: 'Home',
    body: 'Archive a PDF or public web page locally, then browse, filter, reopen, edit metadata, or delete it without relying on a hosted service.'
  },
  add: {
    eyebrow: 'Source Archive V1',
    title: 'Add',
    body: 'Archive either a local PDF or a public URL into managed storage with manual metadata.'
  },
  browse: {
    eyebrow: 'Source Archive V1',
    title: 'Browse',
    body: 'Review saved sources, open archived PDFs, reopen original URLs, and edit title, note, or tags without touching the archived file.'
  }
};

let activeView: AppView = 'home';
let runtimeInfo: RuntimeInfo | null = null;
let addMode: AddMode = 'pdf';
let addPdfState: AddPdfState = createInitialAddPdfState();
let addUrlState: AddUrlState = createInitialAddUrlState();
let browseState: BrowseState = {
  errorMessage: null,
  isLoading: false,
  items: [],
  knownTags: [],
  selectedTags: [],
  successMessage: null
};
let browseEditState: BrowseEditState = createInitialBrowseEditState();

function createInitialAddPdfState(): AddPdfState {
  return {
    errorMessage: null,
    isSaving: false,
    note: '',
    pdfFile: null,
    successMessage: null,
    tagInput: '',
    tags: [],
    title: ''
  };
}

function createInitialAddUrlState(): AddUrlState {
  return {
    errorMessage: null,
    isSaving: false,
    note: '',
    successMessage: null,
    tagInput: '',
    tags: [],
    title: '',
    url: ''
  };
}

function createInitialBrowseEditState(): BrowseEditState {
  return {
    errorMessage: null,
    id: null,
    isSaving: false,
    note: '',
    successMessage: null,
    tagInput: '',
    tags: [],
    title: ''
  };
}

function setActiveView(nextView: AppView): void {
  activeView = nextView;
  render();
  if (nextView === 'add') {
    void loadKnownTags();
  }
  if (nextView === 'browse') {
    void loadBrowseData();
  }
}

function renderIfActiveView(view: AppView): void {
  if (activeView === view) {
    render();
  }
}

function render(): void {
  const current = viewContent[activeView];
  const runtime = runtimeInfo
    ? `Electron ${runtimeInfo.electron} | Chromium ${runtimeInfo.chrome} | Node ${runtimeInfo.node}`
    : 'Loading runtime details...';

  rootElement.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div>
          <p class="brand-kicker">Offline source capture</p>
          <h1>${APP_NAME}</h1>
          <p class="brand-copy">
            A focused desktop home for saving PDFs and web sources locally.
          </p>
        </div>
        <nav class="nav" aria-label="Primary">
          ${renderNavButton('home', 'Home')}
          ${renderNavButton('add', 'Add')}
          ${renderNavButton('browse', 'Browse')}
        </nav>
        <p class="runtime">${runtime}</p>
      </aside>

      <main class="content">
        <section class="hero">
          <p class="eyebrow">${current.eyebrow}</p>
          <h2>${current.title}</h2>
          <p class="body-copy">${current.body}</p>
        </section>

        ${renderViewPanel()}
      </main>
    </div>
  `;

  bindNavigation();
  bindViewInteractions();
}

function renderViewPanel(): string {
  switch (activeView) {
    case 'home':
      return `
        <section class="panel">
          <h3>Current Screen</h3>
          <p>
            You are viewing <strong>Home</strong>. Use the navigation to switch
            between the three milestone screens without restarting the app.
          </p>
        </section>
      `;
    case 'add':
      return renderAddPanel();
    case 'browse':
      return renderBrowsePanel();
    default:
      return '';
  }
}

function renderAddPanel(): string {
  return `
    <section class="panel panel-form">
      <div class="panel-heading">
        <div>
          <h3>Add Source</h3>
          <p class="panel-copy">Choose whether you are archiving a local PDF or a public URL. Saved content is copied into managed app storage.</p>
        </div>
        <div class="mode-toggle" role="tablist" aria-label="Add source mode">
          ${renderAddModeButton('pdf', 'PDF')}
          ${renderAddModeButton('url', 'URL')}
        </div>
      </div>

      ${addMode === 'pdf' ? renderPdfAddForm() : renderUrlAddForm()}
    </section>
  `;
}

function renderAddModeButton(mode: AddMode, label: string): string {
  const isActive = addMode === mode;
  return `
    <button
      class="mode-switch${isActive ? ' is-active' : ''}"
      type="button"
      data-add-mode="${mode}"
      aria-pressed="${isActive ? 'true' : 'false'}"
    >
      ${label}
    </button>
  `;
}

function renderPdfAddForm(): string {
  const canSave =
    addPdfState.title.trim().length > 0 && addPdfState.pdfFile !== null && !addPdfState.isSaving;
  const successMarkup = addPdfState.successMessage
    ? `<p class="feedback feedback-success" role="status">${escapeHtml(addPdfState.successMessage)}</p>`
    : '';
  const errorMarkup = addPdfState.errorMessage
    ? `<p class="feedback feedback-error" role="alert">${escapeHtml(addPdfState.errorMessage)}</p>`
    : '';
  const tagMarkup =
    addPdfState.tags.length > 0
      ? addPdfState.tags.map((tag) => renderEditableTagChip(tag, 'add-pdf')).join('')
      : '<p class="muted-copy">No tags added yet.</p>';
  const existingTagMarkup = renderExistingTagButtons(addPdfState.tags, 'add-pdf');

  return `
    <div class="panel-heading panel-subheading">
      <div>
        <h4>Import PDF</h4>
        <p class="panel-copy">Choose a local PDF, add manual metadata, and save it into managed app storage.</p>
      </div>
      <span class="mode-pill">PDF mode</span>
    </div>

    ${successMarkup}
    ${errorMarkup}

    <form id="add-pdf-form" class="form-grid">
      <label class="field">
        <span class="field-label">Title</span>
        <input id="pdf-title-input" name="title" type="text" value="${escapeAttribute(addPdfState.title)}" placeholder="e.g. Notes on archival workflows" />
      </label>

      <div class="field">
        <span class="field-label">PDF file</span>
        <div class="file-picker-row">
          <button id="pick-pdf-button" class="secondary-button" type="button">Choose PDF</button>
          <span class="file-picker-name">${addPdfState.pdfFile ? escapeHtml(addPdfState.pdfFile.fileName) : 'No file selected'}</span>
        </div>
      </div>

      <label class="field field-full">
        <span class="field-label">Note</span>
        <textarea id="pdf-note-input" name="note" rows="4" placeholder="Optional note about why you saved this source.">${escapeHtml(addPdfState.note)}</textarea>
      </label>

      <div class="field field-full">
        <span class="field-label">Tags</span>
        <div class="tag-entry-row">
          <input id="pdf-tag-input" type="text" value="${escapeAttribute(addPdfState.tagInput)}" placeholder="Enter a tag and press Add or Enter" />
          <button id="pdf-add-tag-button" class="secondary-button" type="button">Add Tag</button>
        </div>
        <div class="tag-chip-list">${tagMarkup}</div>
        <div class="existing-tag-section">
          <p class="muted-copy">Add existing tags:</p>
          <div class="existing-tag-list">${existingTagMarkup}</div>
        </div>
      </div>

      <div class="form-actions">
        <button id="save-pdf-button" class="primary-button" type="submit" ${canSave ? '' : 'disabled'}>
          ${addPdfState.isSaving ? 'Saving...' : 'Save PDF'}
        </button>
      </div>
    </form>
  `;
}

function renderUrlAddForm(): string {
  const canSave =
    addUrlState.title.trim().length > 0 && addUrlState.url.trim().length > 0 && !addUrlState.isSaving;
  const successMarkup = addUrlState.successMessage
    ? `<p class="feedback feedback-success" role="status">${escapeHtml(addUrlState.successMessage)}</p>`
    : '';
  const errorMarkup = addUrlState.errorMessage
    ? `<p class="feedback feedback-error" role="alert">${escapeHtml(addUrlState.errorMessage)}</p>`
    : '';
  const tagMarkup =
    addUrlState.tags.length > 0
      ? addUrlState.tags.map((tag) => renderEditableTagChip(tag, 'add-url')).join('')
      : '<p class="muted-copy">No tags added yet.</p>';
  const existingTagMarkup = renderExistingTagButtons(addUrlState.tags, 'add-url');

  return `
    <div class="panel-heading panel-subheading">
      <div>
        <h4>Archive Public URL</h4>
        <p class="panel-copy">Capture a public web page into a managed PDF, then save it with manual metadata and the original URL.</p>
      </div>
      <span class="mode-pill">URL mode</span>
    </div>

    ${successMarkup}
    ${errorMarkup}

    <form id="add-url-form" class="form-grid">
      <label class="field field-full">
        <span class="field-label">Public URL</span>
        <input id="url-input" name="url" type="url" value="${escapeAttribute(addUrlState.url)}" placeholder="https://example.com/article" />
      </label>

      <label class="field">
        <span class="field-label">Title</span>
        <input id="url-title-input" name="title" type="text" value="${escapeAttribute(addUrlState.title)}" placeholder="e.g. Archived article on preservation" />
      </label>

      <label class="field field-full">
        <span class="field-label">Note</span>
        <textarea id="url-note-input" name="note" rows="4" placeholder="Optional note about why you saved this source.">${escapeHtml(addUrlState.note)}</textarea>
      </label>

      <div class="field field-full">
        <span class="field-label">Tags</span>
        <div class="tag-entry-row">
          <input id="url-tag-input" type="text" value="${escapeAttribute(addUrlState.tagInput)}" placeholder="Enter a tag and press Add or Enter" />
          <button id="url-add-tag-button" class="secondary-button" type="button">Add Tag</button>
        </div>
        <div class="tag-chip-list">${tagMarkup}</div>
        <div class="existing-tag-section">
          <p class="muted-copy">Add existing tags:</p>
          <div class="existing-tag-list">${existingTagMarkup}</div>
        </div>
      </div>

      <div class="form-actions">
        <button id="save-url-button" class="primary-button" type="submit" ${canSave ? '' : 'disabled'}>
          ${addUrlState.isSaving ? 'Capturing and Saving...' : 'Save URL'}
        </button>
      </div>

      <p class="muted-copy">Public http and https pages only. If capture fails, your entered URL, title, note, and tags stay in place so you can retry.</p>
    </form>
  `;
}

function renderBrowsePanel(): string {
  if (browseState.isLoading) {
    return `
      <section class="panel">
        <h3>Loading Sources</h3>
        <p>Fetching saved sources from local storage...</p>
      </section>
    `;
  }

  if (browseState.errorMessage && browseState.items.length === 0) {
    return `
      <section class="panel">
        <h3>Browse Error</h3>
        <p class="feedback feedback-error" role="alert">${escapeHtml(browseState.errorMessage)}</p>
        <div class="form-actions">
          <button id="browse-retry-button" class="secondary-button" type="button">Retry</button>
        </div>
      </section>
    `;
  }

  if (browseState.items.length === 0) {
    return `
      <section class="panel">
        <h3>No Sources Yet</h3>
        <p>Add a PDF or URL on the Add screen and it will show up here for browsing and metadata edits.</p>
      </section>
    `;
  }

  const errorMarkup = browseState.errorMessage
    ? `<p class="feedback feedback-error" role="alert">${escapeHtml(browseState.errorMessage)}</p>`
    : '';
  const successMarkup = browseState.successMessage
    ? `<p class="feedback feedback-success" role="status">${escapeHtml(browseState.successMessage)}</p>`
    : '';
  const filteredItems = getFilteredBrowseItems();
  const filterMarkup =
    browseState.knownTags.length > 0
      ? browseState.knownTags
          .map((tag) => {
            const isSelected = browseState.selectedTags.includes(tag.name);
            return `
              <button
                type="button"
                class="filter-chip${isSelected ? ' is-selected' : ''}"
                data-filter-tag="${escapeAttribute(tag.name)}"
                aria-pressed="${isSelected ? 'true' : 'false'}"
              >
                ${escapeHtml(tag.name)}
              </button>
            `;
          })
          .join('')
      : '<p class="muted-copy">No tags available yet.</p>';

  return `
    <section class="panel panel-form">
      <div class="panel-heading">
        <div>
          <h3>Saved Sources</h3>
          <p class="panel-copy">${browseState.items.length} source${browseState.items.length === 1 ? '' : 's'} available locally.</p>
        </div>
        <div class="browse-toolbar">
          <button id="open-storage-folder-button" class="secondary-button" type="button">Open Storage Folder</button>
          <button id="browse-refresh-button" class="secondary-button" type="button">Refresh</button>
        </div>
      </div>
      <div class="filter-panel">
        <div>
          <p class="field-label">Filter by tags</p>
          <p class="muted-copy">Selected tags must all be present on a source.</p>
        </div>
        <div class="filter-chip-list">${filterMarkup}</div>
        ${
          browseState.selectedTags.length > 0
            ? '<button id="clear-filters-button" class="secondary-button" type="button">Clear Filters</button>'
            : ''
        }
      </div>
      ${errorMarkup}
      ${successMarkup}
      <div class="browse-list">
        ${
          filteredItems.length > 0
            ? filteredItems.map((item) => renderBrowseItem(item)).join('')
            : '<article class="browse-card"><p class="browse-note">No sources match all selected tags.</p></article>'
        }
      </div>
    </section>
  `;
}

function renderBrowseItem(item: SourceRecord): string {
  const isEditing = browseEditState.id === item.id;
  const createdLabel = formatDisplayDate(item.createdAt);

  if (!isEditing) {
    const tagMarkup =
      item.tags.length > 0
        ? item.tags.map((tag) => `<span class="tag-chip tag-chip-static">${escapeHtml(tag)}</span>`).join('')
        : '<span class="muted-copy">No tags</span>';
    const originalUrlMarkup =
      item.sourceType === 'url' && item.originalUrl
        ? `<p class="browse-link"><strong>Original URL:</strong> <code>${escapeHtml(item.originalUrl)}</code></p>`
        : '';
    const originalUrlButton =
      item.sourceType === 'url' && item.originalUrl
        ? `<button class="secondary-button" type="button" data-open-original-url="${item.id}">Open Original URL</button>`
        : '';

    return `
      <article class="browse-card" data-source-id="${item.id}">
        <div class="browse-card-header">
          <div>
            <h4>${escapeHtml(item.title)}</h4>
            <p class="browse-meta">${escapeHtml(item.sourceType.toUpperCase())} source | Added ${escapeHtml(createdLabel)}</p>
          </div>
          <div class="browse-actions">
            <button class="secondary-button" type="button" data-open-pdf="${item.id}">Open PDF</button>
            ${originalUrlButton}
            <button class="secondary-button" type="button" data-edit-source="${item.id}">Edit Metadata</button>
            <button class="danger-button" type="button" data-delete-source="${item.id}">Delete</button>
          </div>
        </div>
        ${originalUrlMarkup}
        <p class="browse-note">${item.note ? escapeHtml(item.note) : 'No note added.'}</p>
        <div class="tag-chip-list">${tagMarkup}</div>
      </article>
    `;
  }

  const successMarkup = browseEditState.successMessage
    ? `<p class="feedback feedback-success" role="status">${escapeHtml(browseEditState.successMessage)}</p>`
    : '';
  const errorMarkup = browseEditState.errorMessage
    ? `<p class="feedback feedback-error" role="alert">${escapeHtml(browseEditState.errorMessage)}</p>`
    : '';
  const tagMarkup =
    browseEditState.tags.length > 0
      ? browseEditState.tags.map((tag) => renderEditableTagChip(tag, 'browse')).join('')
      : '<p class="muted-copy">No tags added yet.</p>';
  const knownTagMarkup =
    browseState.knownTags.length > 0
      ? browseState.knownTags.map((tag) => escapeHtml(tag.name)).join(', ')
      : 'none yet';
  const existingTagMarkup = renderExistingTagButtons(browseEditState.tags, 'browse');
  const originalUrlMarkup =
    item.sourceType === 'url' && item.originalUrl
      ? `<p class="browse-link"><strong>Original URL:</strong> <code>${escapeHtml(item.originalUrl)}</code></p>`
      : '';
  const originalUrlButton =
    item.sourceType === 'url' && item.originalUrl
      ? `<button class="secondary-button" type="button" data-open-original-url="${item.id}">Open Original URL</button>`
      : '';

  return `
    <article class="browse-card browse-card-editing" data-source-id="${item.id}">
      <div class="browse-card-header">
        <div>
          <h4>Editing Metadata</h4>
          <p class="browse-meta">Underlying PDF and original source fields stay immutable.</p>
        </div>
      </div>
      ${successMarkup}
      ${errorMarkup}
      ${originalUrlMarkup}
      <form class="form-grid browse-edit-form" data-edit-form="${item.id}">
        <label class="field">
          <span class="field-label">Title</span>
          <input id="browse-title-input" type="text" value="${escapeAttribute(browseEditState.title)}" />
        </label>

        <label class="field field-full">
          <span class="field-label">Note</span>
          <textarea id="browse-note-input" rows="4">${escapeHtml(browseEditState.note)}</textarea>
        </label>

        <div class="field field-full">
          <span class="field-label">Tags</span>
          <div class="tag-entry-row">
            <input id="browse-tag-input" type="text" value="${escapeAttribute(browseEditState.tagInput)}" placeholder="Enter a tag and press Add or Enter" />
            <button id="browse-add-tag-button" class="secondary-button" type="button">Add Tag</button>
          </div>
          <div class="tag-chip-list">${tagMarkup}</div>
          <div class="existing-tag-section">
            <p class="muted-copy">Add existing tags:</p>
            <div class="existing-tag-list">${existingTagMarkup}</div>
          </div>
          <p class="muted-copy">Known tags: ${knownTagMarkup}</p>
        </div>

        <div class="form-actions">
          <button id="browse-save-button" class="primary-button" type="submit" ${browseEditState.isSaving ? 'disabled' : ''}>
            ${browseEditState.isSaving ? 'Saving...' : 'Save Metadata'}
          </button>
          <button id="browse-cancel-button" class="secondary-button" type="button">Cancel</button>
          <button class="secondary-button" type="button" data-open-pdf="${item.id}">Open PDF</button>
          ${originalUrlButton}
          <button class="danger-button" type="button" data-delete-source="${item.id}">Delete</button>
        </div>
      </form>
    </article>
  `;
}

function renderEditableTagChip(tag: string, scope: 'add-pdf' | 'add-url' | 'browse'): string {
  return `
    <span class="tag-chip">
      ${escapeHtml(tag)}
      <button type="button" class="tag-chip-remove" data-tag-remove="${scope}:${escapeAttribute(tag)}" aria-label="Remove tag ${escapeAttribute(tag)}">
        x
      </button>
    </span>
  `;
}

function renderExistingTagButtons(
  selectedTags: string[],
  scope: 'add-pdf' | 'add-url' | 'browse'
): string {
  const availableTags = browseState.knownTags.filter((tag) => !selectedTags.includes(tag.name));
  if (availableTags.length === 0) {
    return '<p class="muted-copy">No additional existing tags available.</p>';
  }

  return availableTags
    .map(
      (tag) => `
        <button
          type="button"
          class="existing-tag-button"
          data-existing-tag-add="${scope}:${escapeAttribute(tag.name)}"
        >
          ${escapeHtml(tag.name)}
        </button>
      `
    )
    .join('');
}

function bindNavigation(): void {
  const navButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-view]');
  navButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const nextView = button.dataset.view as AppView | undefined;
      if (nextView) {
        setActiveView(nextView);
      }
    });
  });
}

function bindViewInteractions(): void {
  if (activeView === 'add') {
    bindAddViewInteractions();
    return;
  }

  if (activeView === 'browse') {
    bindBrowseViewInteractions();
  }
}

function bindAddViewInteractions(): void {
  const modeButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-add-mode]');
  modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const nextMode = button.dataset.addMode as AddMode | undefined;
      if (!nextMode || nextMode === addMode) {
        return;
      }

      addMode = nextMode;
      render();
    });
  });

  if (addMode === 'pdf') {
    bindPdfAddInteractions();
  } else {
    bindUrlAddInteractions();
  }

  bindTagRemoveButtons();
  bindExistingTagButtons();
}

function bindPdfAddInteractions(): void {
  const titleInput = rootElement.querySelector<HTMLInputElement>('#pdf-title-input');
  titleInput?.addEventListener('input', (event) => {
    addPdfState.title = (event.currentTarget as HTMLInputElement).value;
    addPdfState.successMessage = null;
    clearAddFeedbackMessages('pdf');
    syncAddSaveButtonState();
  });

  const noteInput = rootElement.querySelector<HTMLTextAreaElement>('#pdf-note-input');
  noteInput?.addEventListener('input', (event) => {
    addPdfState.note = (event.currentTarget as HTMLTextAreaElement).value;
    addPdfState.successMessage = null;
    clearAddFeedbackMessages('pdf');
  });

  const tagInput = rootElement.querySelector<HTMLInputElement>('#pdf-tag-input');
  tagInput?.addEventListener('input', (event) => {
    addPdfState.tagInput = (event.currentTarget as HTMLInputElement).value;
    addPdfState.successMessage = null;
    clearAddFeedbackMessages('pdf');
  });
  tagInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitTagInput('add-pdf');
    }
  });

  const addTagButton = rootElement.querySelector<HTMLButtonElement>('#pdf-add-tag-button');
  addTagButton?.addEventListener('click', () => {
    commitTagInput('add-pdf');
  });

  const pickPdfButton = rootElement.querySelector<HTMLButtonElement>('#pick-pdf-button');
  pickPdfButton?.addEventListener('click', () => {
    void handlePickPdfFile();
  });

  const form = rootElement.querySelector<HTMLFormElement>('#add-pdf-form');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    void handleSavePdfSource();
  });
}

function bindUrlAddInteractions(): void {
  const urlInput = rootElement.querySelector<HTMLInputElement>('#url-input');
  urlInput?.addEventListener('input', (event) => {
    addUrlState.url = (event.currentTarget as HTMLInputElement).value;
    addUrlState.successMessage = null;
    clearAddFeedbackMessages('url');
    syncAddSaveButtonState();
  });

  const titleInput = rootElement.querySelector<HTMLInputElement>('#url-title-input');
  titleInput?.addEventListener('input', (event) => {
    addUrlState.title = (event.currentTarget as HTMLInputElement).value;
    addUrlState.successMessage = null;
    clearAddFeedbackMessages('url');
    syncAddSaveButtonState();
  });

  const noteInput = rootElement.querySelector<HTMLTextAreaElement>('#url-note-input');
  noteInput?.addEventListener('input', (event) => {
    addUrlState.note = (event.currentTarget as HTMLTextAreaElement).value;
    addUrlState.successMessage = null;
    clearAddFeedbackMessages('url');
  });

  const tagInput = rootElement.querySelector<HTMLInputElement>('#url-tag-input');
  tagInput?.addEventListener('input', (event) => {
    addUrlState.tagInput = (event.currentTarget as HTMLInputElement).value;
    addUrlState.successMessage = null;
    clearAddFeedbackMessages('url');
  });
  tagInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitTagInput('add-url');
    }
  });

  const addTagButton = rootElement.querySelector<HTMLButtonElement>('#url-add-tag-button');
  addTagButton?.addEventListener('click', () => {
    commitTagInput('add-url');
  });

  const form = rootElement.querySelector<HTMLFormElement>('#add-url-form');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    void handleSaveUrlSource();
  });
}

function bindBrowseViewInteractions(): void {
  const retryButton = rootElement.querySelector<HTMLButtonElement>('#browse-retry-button');
  retryButton?.addEventListener('click', () => {
    void loadBrowseData();
  });

  const refreshButton = rootElement.querySelector<HTMLButtonElement>('#browse-refresh-button');
  refreshButton?.addEventListener('click', () => {
    void loadBrowseData();
  });

  const openStorageFolderButton = rootElement.querySelector<HTMLButtonElement>('#open-storage-folder-button');
  openStorageFolderButton?.addEventListener('click', () => {
    void handleOpenStorageFolder();
  });

  const clearFiltersButton = rootElement.querySelector<HTMLButtonElement>('#clear-filters-button');
  clearFiltersButton?.addEventListener('click', () => {
    browseState = {
      ...browseState,
      selectedTags: []
    };
    browseEditState = createInitialBrowseEditState();
    render();
  });

  const filterButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-filter-tag]');
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const tag = button.dataset.filterTag;
      if (!tag) {
        return;
      }

      const selectedTags = browseState.selectedTags.includes(tag)
        ? browseState.selectedTags.filter((existingTag) => existingTag !== tag)
        : [...browseState.selectedTags, tag];

      browseState = {
        ...browseState,
        selectedTags
      };
      browseEditState = createInitialBrowseEditState();
      render();
    });
  });

  const openButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-open-pdf]');
  openButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.openPdf);
      if (!Number.isNaN(id)) {
        void handleOpenPdf(id);
      }
    });
  });

  const openOriginalUrlButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-open-original-url]');
  openOriginalUrlButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.openOriginalUrl);
      if (!Number.isNaN(id)) {
        void handleOpenOriginalUrl(id);
      }
    });
  });

  const editButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-edit-source]');
  editButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.editSource);
      if (!Number.isNaN(id)) {
        startEditingSource(id);
      }
    });
  });

  const deleteButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-delete-source]');
  deleteButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.deleteSource);
      if (!Number.isNaN(id)) {
        void handleDeleteSource(id);
      }
    });
  });

  if (browseEditState.id !== null) {
    const titleInput = rootElement.querySelector<HTMLInputElement>('#browse-title-input');
    titleInput?.addEventListener('input', (event) => {
      browseEditState.title = (event.currentTarget as HTMLInputElement).value;
      browseEditState.successMessage = null;
      clearBrowseFeedbackMessages();
    });

    const noteInput = rootElement.querySelector<HTMLTextAreaElement>('#browse-note-input');
    noteInput?.addEventListener('input', (event) => {
      browseEditState.note = (event.currentTarget as HTMLTextAreaElement).value;
      browseEditState.successMessage = null;
      clearBrowseFeedbackMessages();
    });

    const tagInput = rootElement.querySelector<HTMLInputElement>('#browse-tag-input');
    tagInput?.addEventListener('input', (event) => {
      browseEditState.tagInput = (event.currentTarget as HTMLInputElement).value;
      browseEditState.successMessage = null;
      clearBrowseFeedbackMessages();
    });
    tagInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        commitTagInput('browse');
      }
    });

    const addTagButton = rootElement.querySelector<HTMLButtonElement>('#browse-add-tag-button');
    addTagButton?.addEventListener('click', () => {
      commitTagInput('browse');
    });

    const cancelButton = rootElement.querySelector<HTMLButtonElement>('#browse-cancel-button');
    cancelButton?.addEventListener('click', () => {
      browseEditState = createInitialBrowseEditState();
      render();
    });

    const editForm = rootElement.querySelector<HTMLFormElement>('[data-edit-form]');
    editForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      void handleSaveBrowseMetadata();
    });
  }

  bindTagRemoveButtons();
  bindExistingTagButtons();
}

function bindTagRemoveButtons(): void {
  const removeTagButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-tag-remove]');
  removeTagButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const payload = button.dataset.tagRemove;
      if (!payload) {
        return;
      }

      const [scope, ...tagParts] = payload.split(':');
      const tag = tagParts.join(':');
      if (!tag) {
        return;
      }

      if (scope === 'add-pdf') {
        addPdfState = {
          ...addPdfState,
          tags: addPdfState.tags.filter((existingTag) => existingTag !== tag),
          successMessage: null
        };
        render();
        return;
      }

      if (scope === 'add-url') {
        addUrlState = {
          ...addUrlState,
          tags: addUrlState.tags.filter((existingTag) => existingTag !== tag),
          successMessage: null
        };
        render();
        return;
      }

      if (scope === 'browse') {
        browseEditState = {
          ...browseEditState,
          tags: browseEditState.tags.filter((existingTag) => existingTag !== tag),
          successMessage: null
        };
        render();
      }
    });
  });
}

function bindExistingTagButtons(): void {
  const existingTagButtons = rootElement.querySelectorAll<HTMLButtonElement>('[data-existing-tag-add]');
  existingTagButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const payload = button.dataset.existingTagAdd;
      if (!payload) {
        return;
      }

      const [scope, ...tagParts] = payload.split(':');
      const tag = tagParts.join(':');
      if (!tag) {
        return;
      }

      addExistingTag(scope as 'add-pdf' | 'add-url' | 'browse', tag);
    });
  });
}

function addExistingTag(scope: 'add-pdf' | 'add-url' | 'browse', tag: string): void {
  if (scope === 'add-pdf') {
    if (addPdfState.tags.includes(tag)) {
      return;
    }

    addPdfState = {
      ...addPdfState,
      errorMessage: null,
      successMessage: null,
      tags: [...addPdfState.tags, tag]
    };
    render();
    return;
  }

  if (scope === 'add-url') {
    if (addUrlState.tags.includes(tag)) {
      return;
    }

    addUrlState = {
      ...addUrlState,
      errorMessage: null,
      successMessage: null,
      tags: [...addUrlState.tags, tag]
    };
    render();
    return;
  }

  if (browseEditState.tags.includes(tag)) {
    return;
  }

  browseEditState = {
    ...browseEditState,
    errorMessage: null,
    successMessage: null,
    tags: [...browseEditState.tags, tag]
  };
  render();
}

async function loadKnownTags(): Promise<void> {
  try {
    const knownTags = await window.sourceArchive.listTags();
    browseState = {
      ...browseState,
      knownTags,
      selectedTags: browseState.selectedTags.filter((tag) => knownTags.some((knownTag) => knownTag.name === tag))
    };
    renderIfActiveView('add');
    renderIfActiveView('browse');
  } catch {
    // Keep the current UI usable even if tag suggestions cannot be loaded.
  }
}

function clearAddFeedbackMessages(mode: AddMode): void {
  if (mode === 'pdf') {
    addPdfState.errorMessage = null;
    addPdfState.successMessage = null;
  } else {
    addUrlState.errorMessage = null;
    addUrlState.successMessage = null;
  }

  const feedbackNodes = rootElement.querySelectorAll('.feedback');
  feedbackNodes.forEach((node) => node.remove());
}

function clearBrowseFeedbackMessages(): void {
  browseEditState.errorMessage = null;
  browseEditState.successMessage = null;

  const feedbackNodes = rootElement.querySelectorAll('.feedback');
  feedbackNodes.forEach((node) => node.remove());
}

function syncAddSaveButtonState(): void {
  if (addMode === 'pdf') {
    const saveButton = rootElement.querySelector<HTMLButtonElement>('#save-pdf-button');
    if (!saveButton) {
      return;
    }

    saveButton.disabled =
      addPdfState.title.trim().length === 0 || addPdfState.pdfFile === null || addPdfState.isSaving;
    return;
  }

  const saveButton = rootElement.querySelector<HTMLButtonElement>('#save-url-button');
  if (!saveButton) {
    return;
  }

  saveButton.disabled =
    addUrlState.title.trim().length === 0 || addUrlState.url.trim().length === 0 || addUrlState.isSaving;
}

function commitTagInput(scope: 'add-pdf' | 'add-url' | 'browse'): void {
  if (scope === 'add-pdf') {
    const normalized = addPdfState.tagInput.trim().toLowerCase();
    if (!normalized) {
      return;
    }

    if (addPdfState.tags.includes(normalized)) {
      addPdfState = {
        ...addPdfState,
        tagInput: '',
        errorMessage: null
      };
      render();
      return;
    }

    addPdfState = {
      ...addPdfState,
      errorMessage: null,
      successMessage: null,
      tagInput: '',
      tags: [...addPdfState.tags, normalized]
    };
    render();
    return;
  }

  if (scope === 'add-url') {
    const normalized = addUrlState.tagInput.trim().toLowerCase();
    if (!normalized) {
      return;
    }

    if (addUrlState.tags.includes(normalized)) {
      addUrlState = {
        ...addUrlState,
        tagInput: '',
        errorMessage: null
      };
      render();
      return;
    }

    addUrlState = {
      ...addUrlState,
      errorMessage: null,
      successMessage: null,
      tagInput: '',
      tags: [...addUrlState.tags, normalized]
    };
    render();
    return;
  }

  const normalized = browseEditState.tagInput.trim().toLowerCase();
  if (!normalized) {
    return;
  }

  if (browseEditState.tags.includes(normalized)) {
    browseEditState = {
      ...browseEditState,
      tagInput: '',
      errorMessage: null
    };
    render();
    return;
  }

  browseEditState = {
    ...browseEditState,
    errorMessage: null,
    successMessage: null,
    tagInput: '',
    tags: [...browseEditState.tags, normalized]
  };
  render();
}

async function handlePickPdfFile(): Promise<void> {
  addPdfState = {
    ...addPdfState,
    errorMessage: null,
    successMessage: null
  };
  render();

  try {
    const pickedFile = await window.sourceArchive.pickPdfFile();
    if (!pickedFile) {
      return;
    }

    addPdfState = {
      ...addPdfState,
      pdfFile: pickedFile
    };
    render();
  } catch (error) {
    addPdfState = {
      ...addPdfState,
      errorMessage: `Unable to choose a PDF: ${getErrorMessage(error)}`
    };
    render();
  }
}

async function handleSavePdfSource(): Promise<void> {
  const title = addPdfState.title.trim();
  const pdfFile = addPdfState.pdfFile;

  if (!title) {
    addPdfState = {
      ...addPdfState,
      errorMessage: 'Title is required before saving.',
      successMessage: null
    };
    render();
    return;
  }

  if (!pdfFile) {
    addPdfState = {
      ...addPdfState,
      errorMessage: 'Choose a PDF file before saving.',
      successMessage: null
    };
    render();
    return;
  }

  const input: CreatePdfSourceInput = {
    filePath: pdfFile.filePath,
    title,
    note: addPdfState.note.trim() || null,
    tags: addPdfState.tags
  };

  addPdfState = {
    ...addPdfState,
    errorMessage: null,
    isSaving: true,
    successMessage: null
  };
  render();

  try {
    const savedSource = await window.sourceArchive.createPdfSource(input);
    addPdfState = createInitialAddPdfState();
    addPdfState.successMessage = `Saved "${savedSource.title}" to managed storage.`;
    render();
  } catch (error) {
    addPdfState = {
      ...addPdfState,
      errorMessage: getErrorMessage(error),
      isSaving: false,
      successMessage: null
    };
    render();
    return;
  }

  addPdfState = {
    ...addPdfState,
    isSaving: false
  };
  render();
}

async function handleSaveUrlSource(): Promise<void> {
  const title = addUrlState.title.trim();
  const url = addUrlState.url.trim();

  if (!url) {
    addUrlState = {
      ...addUrlState,
      errorMessage: 'URL is required before saving.',
      successMessage: null
    };
    render();
    return;
  }

  if (!title) {
    addUrlState = {
      ...addUrlState,
      errorMessage: 'Title is required before saving.',
      successMessage: null
    };
    render();
    return;
  }

  const input: CreateUrlSourceInput = {
    url,
    title,
    note: addUrlState.note.trim() || null,
    tags: addUrlState.tags
  };

  addUrlState = {
    ...addUrlState,
    errorMessage: null,
    isSaving: true,
    successMessage: null
  };
  render();

  try {
    const savedSource = await window.sourceArchive.createUrlSource(input);
    addUrlState = createInitialAddUrlState();
    addUrlState.successMessage = `Saved "${savedSource.title}" and archived its URL into managed storage.`;
    render();
  } catch (error) {
    addUrlState = {
      ...addUrlState,
      errorMessage: getErrorMessage(error),
      isSaving: false,
      successMessage: null
    };
    render();
    return;
  }

  addUrlState = {
    ...addUrlState,
    isSaving: false
  };
  render();
}

async function loadBrowseData(showLoadingState = true): Promise<void> {
  if (showLoadingState) {
    browseState = {
      ...browseState,
      errorMessage: null,
      isLoading: true,
      successMessage: null
    };
    renderIfActiveView('browse');
  }

  try {
    const [items, knownTags] = await Promise.all([
      window.sourceArchive.listSources(),
      window.sourceArchive.listTags()
    ]);
    browseState = {
      errorMessage: null,
      isLoading: false,
      items,
      knownTags,
      selectedTags: browseState.selectedTags.filter((tag) => knownTags.some((knownTag) => knownTag.name === tag)),
      successMessage: browseState.successMessage
    };

    if (browseEditState.id !== null) {
      const existing = items.find((item) => item.id === browseEditState.id);
      if (!existing) {
        browseEditState = createInitialBrowseEditState();
      }
    }
  } catch (error) {
    browseState = {
      ...browseState,
      errorMessage: getErrorMessage(error),
      isLoading: false
    };
  }

  renderIfActiveView('browse');
}

function startEditingSource(id: number): void {
  const source = browseState.items.find((item) => item.id === id);
  if (!source) {
    return;
  }

  browseEditState = {
    errorMessage: null,
    id: source.id,
    isSaving: false,
    note: source.note ?? '',
    successMessage: null,
    tagInput: '',
    tags: [...source.tags],
    title: source.title
  };
  render();
}

async function handleSaveBrowseMetadata(): Promise<void> {
  const editId = browseEditState.id;
  if (editId === null) {
    return;
  }

  const title = browseEditState.title.trim();
  if (!title) {
    browseEditState = {
      ...browseEditState,
      errorMessage: 'Title is required before saving metadata.'
    };
    render();
    return;
  }

  browseEditState = {
    ...browseEditState,
    errorMessage: null,
    isSaving: true,
    successMessage: null
  };
  render();

  const input: UpdateSourceMetadataFormInput = {
    id: editId,
    note: browseEditState.note.trim() || null,
    tags: browseEditState.tags,
    title
  };

  try {
    await window.sourceArchive.updateSourceMetadata(input);
    browseEditState = createInitialBrowseEditState();
    browseState = {
      ...browseState,
      successMessage: 'Metadata updated successfully.'
    };
    await loadBrowseData(false);
    return;
  } catch (error) {
    browseEditState = {
      ...browseEditState,
      errorMessage: getErrorMessage(error),
      isSaving: false
    };
  }

  render();
}

async function handleOpenPdf(id: number): Promise<void> {
  const source = browseState.items.find((item) => item.id === id);
  if (!source) {
    return;
  }

  try {
    await window.sourceArchive.openPdf(source.storedPdfPath);
  } catch (error) {
    browseState = {
      ...browseState,
      errorMessage: `Unable to open PDF: ${getErrorMessage(error)}`
    };
    render();
  }
}

async function handleOpenOriginalUrl(id: number): Promise<void> {
  const source = browseState.items.find((item) => item.id === id);
  if (!source?.originalUrl) {
    return;
  }

  try {
    await window.sourceArchive.openOriginalUrl(source.originalUrl);
  } catch (error) {
    browseState = {
      ...browseState,
      errorMessage: `Unable to open original URL: ${getErrorMessage(error)}`
    };
    render();
  }
}

async function handleDeleteSource(id: number): Promise<void> {
  const source = browseState.items.find((item) => item.id === id);
  if (!source) {
    return;
  }

  const confirmed = await window.sourceArchive.confirmDeleteSource(source.title);
  if (!confirmed) {
    return;
  }

  browseState = {
    ...browseState,
    errorMessage: null,
    successMessage: null
  };
  renderIfActiveView('browse');

  try {
    const deleted = await window.sourceArchive.deleteSource(id);
    const remainingItems = browseState.items.filter((item) => item.id !== id);
    const remainingKnownTags = deriveKnownTagsFromItems(remainingItems);
    const remainingSelectedTags = browseState.selectedTags.filter((tag) =>
      remainingKnownTags.some((knownTag) => knownTag.name === tag)
    );

    browseState = {
      ...browseState,
      errorMessage: null,
      items: remainingItems,
      knownTags: remainingKnownTags,
      selectedTags: remainingSelectedTags,
      successMessage: `Deleted "${deleted.title}".`
    };

    if (browseEditState.id === id) {
      browseEditState = createInitialBrowseEditState();
    }

    renderIfActiveView('browse');
  } catch (error) {
    browseState = {
      ...browseState,
      errorMessage: `Unable to delete source: ${getErrorMessage(error)}`,
      successMessage: null
    };
    renderIfActiveView('browse');
  }
}

async function handleOpenStorageFolder(): Promise<void> {
  try {
    await window.sourceArchive.openStorageFolder();
  } catch (error) {
    browseState = {
      ...browseState,
      errorMessage: `Unable to open storage folder: ${getErrorMessage(error)}`
    };
    renderIfActiveView('browse');
  }
}

function getFilteredBrowseItems(): SourceRecord[] {
  if (browseState.selectedTags.length === 0) {
    return browseState.items;
  }

  return browseState.items.filter((item) =>
    browseState.selectedTags.every((selectedTag) => item.tags.includes(selectedTag))
  );
}

function deriveKnownTagsFromItems(items: SourceRecord[]): TagRecord[] {
  const uniqueTagNames = [...new Set(items.flatMap((item) => item.tags))].sort((left, right) =>
    left.localeCompare(right)
  );

  return uniqueTagNames.map((name, index) => ({
    id: index + 1,
    name
  }));
}

function renderNavButton(view: AppView, label: string): string {
  const isActive = activeView === view;
  return `
    <button
      class="nav-button${isActive ? ' is-active' : ''}"
      type="button"
      data-view="${view}"
      aria-current="${isActive ? 'page' : 'false'}"
    >
      ${label}
    </button>
  `;
}

function formatDisplayDate(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

async function bootstrap(): Promise<void> {
  render();
  runtimeInfo = await window.sourceArchive.getRuntimeInfo();
  render();
}

void bootstrap();
