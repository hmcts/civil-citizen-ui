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

function showInErrorSummary(problems, summaryTitle) {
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
  const items = problems.map(({targetId, message}) => {
    const link = document.createElement('a');
    link.href = `#${targetId}`;
    link.textContent = message;
    const item = document.createElement('li');
    item.append(link);
    return item;
  });
  summary.querySelector('.govuk-error-summary__list').replaceChildren(...items);
  summary.setAttribute('tabindex', '-1');
  summary.focus();
}

const summaryTitleFrom = (fileRules) => fileRules.errorSummaryTitle || 'There was a problem';

function markFileProblem(fileInput, message, fileRules) {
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
  return {targetId: focusTarget.id, message};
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

function markFieldProblem(field, message, fileRules) {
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
  return {targetId: field.id, message};
}

const isBlank = (field) => !field.value.trim();

function showProblems(saveButton, fileRules, {field, fileInput, fileProblem}) {
  const fieldMessage = field ? saveButton.dataset.autoUploadRequiresError : null;
  const problems = [];
  if (fieldMessage) {
    problems.push(markFieldProblem(field, fieldMessage, fileRules));
  }
  if (fileProblem) {
    problems.push(markFileProblem(fileInput, fileProblem, fileRules));
  }
  if (problems.length) {
    showInErrorSummary(problems, summaryTitleFrom(fileRules));
  } else {
    field?.focus();
  }
}

const isDeleteButton = (button) => button?.value?.startsWith('deleteFile');

function askForFieldBeforeLeaving(form, saveButton, fileInput, field, fileRules) {
  form?.addEventListener('submit', (event) => {
    const submitter = event.submitter;
    if (submitter === saveButton || isDeleteButton(submitter)) {
      return;
    }
    if (fileInput.files?.length > 0 && isBlank(field)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showProblems(saveButton, fileRules, {field});
    }
  }, true);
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
  if (fieldRequiredBeforeUpload) {
    askForFieldBeforeLeaving(saveButton.form, saveButton, fileInput, fieldRequiredBeforeUpload, fileRules);
  }
  fieldRequiredBeforeUpload?.addEventListener('input', () => {
    if (!isBlank(fieldRequiredBeforeUpload)) {
      clearFieldProblem(fieldRequiredBeforeUpload);
    }
  });
  fieldRequiredBeforeUpload?.addEventListener('change', () => {
    if (!isBlank(fieldRequiredBeforeUpload) && fileInput.files?.length > 0) {
      uploadNow(saveButton);
    }
  });

  fileInput.addEventListener('change', () => {
    const filesChosen = fileInput.files?.length > 0;
    if (!filesChosen || fileInput.dataset.clearingRejectedFiles) {
      return;
    }
    clearFileProblem(fileInput);
    const fileProblem = fileProblemFor(fileInput.files, fileRules);
    const missingField = fieldRequiredBeforeUpload && isBlank(fieldRequiredBeforeUpload) ? fieldRequiredBeforeUpload : null;
    if (fileProblem || missingField) {
      showProblems(saveButton, fileRules, {field: missingField, fileInput, fileProblem});
      return;
    }
    uploadNow(saveButton);
  });
}

window.wireAutoUploadButton = wireAutoUpload;

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.js-auto-upload-button').forEach(wireAutoUpload);
});
