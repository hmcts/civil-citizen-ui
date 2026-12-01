const HIDDEN_CLASS = 'govuk-!-display-none';
const FORM_GROUP_ERROR_CLASS = 'govuk-form-group--error';
const FIELD_ERROR_CLASS = 'govuk-input--error';
const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 10;
const ALLOWED_EXTENSIONS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf', 'rtf', 'txt', 'csv', 'jpg', 'jpeg', 'png', 'bmp', 'tif', 'tiff'];

const fieldRequiredBeforeUploadFor = (saveButton) => {
  const fieldId = saveButton.dataset.autoUploadRequires;
  return fieldId ? document.getElementById(fieldId) : null;
};

const extensionOf = (fileName) => {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.substring(dot + 1).toLowerCase();
};

const fileRulesFor = (saveButton) =>
  saveButton.closest('[data-file-type-error], [data-file-size-error], [data-too-many-files-error]')?.dataset ?? {};

const fileProblemFor = (files, fileRules) => {
  const {fileTypeError, fileSizeError, tooManyFilesError} = fileRules;
  if (tooManyFilesError && files.length > MAX_FILES_PER_UPLOAD) {
    return tooManyFilesError;
  }
  for (const file of files) {
    if (fileTypeError && !ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
      return fileTypeError;
    }
    if (fileSizeError && file.size > MAX_FILE_SIZE_BYTES) {
      return fileSizeError;
    }
  }
  return null;
};

const formGroupOf = (fileInput) => fileInput.closest('.govuk-form-group') || fileInput.parentElement;

const focusTargetFor = (fileInput) =>
  fileInput.closest('.govuk-file-upload-wrapper')?.querySelector('.govuk-file-upload-button') || fileInput;

function clearFileProblem(fileInput) {
  const formGroup = formGroupOf(fileInput);
  formGroup.querySelector('.js-file-problem')?.remove();
  if (!formGroup.querySelector('.govuk-error-message')) {
    formGroup.classList.remove(FORM_GROUP_ERROR_CLASS);
  }
}

function showInErrorSummary(targetId, message, summaryTitle) {
  let summary = document.querySelector('.govuk-error-summary');
  if (!summary) {
    summary = document.createElement('div');
    summary.className = 'govuk-error-summary';
    summary.innerHTML = '<div role="alert"><h2 class="govuk-error-summary__title"></h2>'
      + '<div class="govuk-error-summary__body"><ul class="govuk-list govuk-error-summary__list"></ul></div></div>';
    summary.querySelector('.govuk-error-summary__title').textContent = summaryTitle;
    const summaryArea = document.querySelector('main .govuk-grid-row') || document.querySelector('main') || document.body;
    summaryArea.prepend(summary);
  }
  const link = document.createElement('a');
  link.href = `#${targetId}`;
  link.textContent = message;
  const item = document.createElement('li');
  item.append(link);
  summary.querySelector('.govuk-error-summary__list').replaceChildren(item);
  summary.setAttribute('tabindex', '-1');
  summary.focus();
}

function showFileProblem(fileInput, message, fileRules) {
  const formGroup = formGroupOf(fileInput);
  formGroup.querySelectorAll('.govuk-error-message').forEach((oldError) => oldError.remove());
  const error = document.createElement('p');
  const focusTarget = focusTargetFor(fileInput);
  error.id = `${focusTarget.id}-file-problem`;
  error.className = 'govuk-error-message js-file-problem';
  const hiddenPrefix = document.createElement('span');
  hiddenPrefix.className = 'govuk-visually-hidden';
  hiddenPrefix.textContent = `${fileRules.errorPrefix || 'Error'}: `;
  error.append(hiddenPrefix, message);
  const label = formGroup.querySelector('label');
  if (label) {
    label.after(error);
  } else {
    formGroup.prepend(error);
  }
  formGroup.classList.add(FORM_GROUP_ERROR_CLASS);
  focusTarget.setAttribute('aria-describedby', error.id);
  fileInput.value = '';
  fileInput.dataset.clearingRejectedFiles = 'true';
  fileInput.dispatchEvent(new window.Event('change'));
  delete fileInput.dataset.clearingRejectedFiles;
  showInErrorSummary(focusTarget.id, message, fileRules.errorSummaryTitle || 'There was a problem');
}

const describedByIdsOf = (field) => (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);

function setDescribedBy(field, ids) {
  if (ids.length) {
    field.setAttribute('aria-describedby', ids.join(' '));
  } else {
    field.removeAttribute('aria-describedby');
  }
}

function clearFieldProblem(field) {
  const formGroup = formGroupOf(field);
  const fieldProblem = formGroup.querySelector('.js-field-problem');
  if (fieldProblem) {
    setDescribedBy(field, describedByIdsOf(field).filter((id) => id !== fieldProblem.id));
    fieldProblem.remove();
  }
  field.classList.remove(FIELD_ERROR_CLASS);
  if (!formGroup.querySelector('.govuk-error-message')) {
    formGroup.classList.remove(FORM_GROUP_ERROR_CLASS);
  }
}

function showFieldProblem(field, message, fileRules) {
  const formGroup = formGroupOf(field);
  formGroup.querySelectorAll('.govuk-error-message').forEach((oldError) => oldError.remove());
  const error = document.createElement('p');
  error.id = `${field.id}-error`;
  error.className = 'govuk-error-message js-field-problem';
  const hiddenPrefix = document.createElement('span');
  hiddenPrefix.className = 'govuk-visually-hidden';
  hiddenPrefix.textContent = `${fileRules.errorPrefix || 'Error'}: `;
  error.append(hiddenPrefix, message);
  field.before(error);
  formGroup.classList.add(FORM_GROUP_ERROR_CLASS);
  field.classList.add(FIELD_ERROR_CLASS);
  setDescribedBy(field, [...describedByIdsOf(field).filter((id) => id !== error.id), error.id]);
  showInErrorSummary(field.id, message, fileRules.errorSummaryTitle || 'There was a problem');
}

function askForFieldBeforeSaving(saveButton, field, fileRules) {
  const message = saveButton.dataset.autoUploadRequiresError;
  if (message) {
    showFieldProblem(field, message, fileRules);
  } else {
    field.focus();
  }
}

function stopLaterSubmits(form) {
  if (!form || form.dataset.autoUploadGuarded) {
    return;
  }
  form.dataset.autoUploadGuarded = 'true';
  form.addEventListener('submit', (event) => {
    if (form.dataset.autoUploadSubmitted) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('pageshow', () => delete form.dataset.autoUploadSubmitted);
}

function uploadNow(saveButton) {
  saveButton.click();
  if (saveButton.form) {
    saveButton.form.dataset.autoUploadSubmitted = 'true';
  }
}

function wireAutoUpload(saveButton) {
  if (saveButton.dataset.autoUploadWired) {
    return;
  }
  saveButton.dataset.autoUploadWired = 'true';
  saveButton.classList.add(HIDDEN_CLASS);

  const uploadBox = saveButton.closest('.row-container, .govuk-inset-text');
  const fileInput = uploadBox?.querySelector('input[type="file"]');
  if (!fileInput) {
    return;
  }
  const fileRules = fileRulesFor(saveButton);
  if (fileRules.fileTypeError) {
    fileInput.setAttribute('accept', ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(','));
  }
  stopLaterSubmits(saveButton.form);
  const fieldRequiredBeforeUpload = fieldRequiredBeforeUploadFor(saveButton);
  fieldRequiredBeforeUpload?.addEventListener('input', () => {
    if (fieldRequiredBeforeUpload.value.trim()) {
      clearFieldProblem(fieldRequiredBeforeUpload);
    }
  });
  fieldRequiredBeforeUpload?.addEventListener('change', () => {
    if (fieldRequiredBeforeUpload.value.trim() && fileInput.files?.length > 0) {
      uploadNow(saveButton);
    }
  });

  fileInput.addEventListener('change', () => {
    const filesChosen = fileInput.files?.length > 0;
    if (!filesChosen || fileInput.dataset.clearingRejectedFiles) {
      return;
    }
    clearFileProblem(fileInput);
    const problem = fileProblemFor(fileInput.files, fileRules);
    if (problem) {
      showFileProblem(fileInput, problem, fileRules);
      return;
    }
    if (fieldRequiredBeforeUpload && !fieldRequiredBeforeUpload.value.trim()) {
      askForFieldBeforeSaving(saveButton, fieldRequiredBeforeUpload, fileRules);
      return;
    }
    uploadNow(saveButton);
  });
}

window.wireAutoUploadButton = wireAutoUpload;

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.js-auto-upload-button').forEach(wireAutoUpload);
});
