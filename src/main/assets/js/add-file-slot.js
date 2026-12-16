import { FileUpload } from 'govuk-frontend';

const HIDDEN_CLASS = 'govuk-!-display-none';
const SLOT_SUFFIX = /-slot-\d+$/;
const FOCUSABLE_UPLOAD_CONTROL = '.govuk-file-upload-button, input[type="file"]';

const slotId = (id, slotIndex) => `${id.replace(SLOT_SUFFIX, '')}-slot-${slotIndex}`;

function createPlainFileInput(originalInput, inputId) {
  const input = document.createElement('input');
  input.type = 'file';
  input.id = inputId;
  input.className = originalInput
    ? originalInput.className.split(/\s+/).filter(className => className && className !== 'govuk-file-upload--error').join(' ')
    : 'govuk-file-upload';
  const inputName = originalInput?.getAttribute('name');
  if (inputName) {
    input.setAttribute('name', inputName);
  }
  input.multiple = Boolean(originalInput?.multiple);
  return input;
}

function renameDescriptionsForSlot(row, describedBy, inputId) {
  return describedBy.split(/\s+/).map((descriptionId) => {
    const description = row.querySelector(`#${CSS.escape(descriptionId)}`);
    if (!description) {
      return descriptionId;
    }
    const descriptionType = descriptionId.match(/-([a-z]+)$/)?.[1] ?? 'description';
    description.id = `${inputId}-${descriptionType}`;
    return description.id;
  }).join(' ');
}

function clearGovukInitialisation(wrapper, label) {
  wrapper.removeAttribute(`data-${FileUpload.moduleName}-init`);
  label.removeAttribute('id');
}

function replaceWithFreshFileUpload(row, slotIndex) {
  const wrapper = row.querySelector('.govuk-file-upload-wrapper');
  const label = row.querySelector('label.govuk-label[for]');
  if (!wrapper || !label) {
    return;
  }

  const inputId = slotId(label.getAttribute('for'), slotIndex);
  const originalInput = wrapper.querySelector('input[type="file"]');
  const freshInput = createPlainFileInput(originalInput, inputId);
  const describedBy = originalInput?.getAttribute('aria-describedby');
  if (describedBy) {
    freshInput.setAttribute('aria-describedby', renameDescriptionsForSlot(row, describedBy, inputId));
  }

  wrapper.replaceChildren(freshInput);
  label.setAttribute('for', inputId);
  clearGovukInitialisation(wrapper, label);

  // eslint-disable-next-line no-new
  new FileUpload(wrapper);
}

function clearErrors(row) {
  row.querySelectorAll('.govuk-error-message').forEach((errorMessage) => errorMessage.remove());
  row.querySelectorAll('.govuk-form-group--error').forEach((formGroup) => formGroup.classList.remove('govuk-form-group--error'));
}

function wireSaveButtonForSlot(row, slotIndex) {
  const saveButton = row.querySelector('.js-auto-upload-button');
  if (!saveButton) {
    return;
  }
  if (saveButton.id) {
    saveButton.id = slotId(saveButton.id, slotIndex);
  }
  if (typeof window.wireAutoUploadButton === 'function') {
    delete saveButton.dataset.autoUploadWired;
    window.wireAutoUploadButton(saveButton);
  }
}

function addUploadSlot(slotsContainer, rows) {
  const slotIndex = rows.length;
  const newRow = rows[slotIndex - 1].cloneNode(true);
  clearErrors(newRow);
  slotsContainer.appendChild(newRow);
  replaceWithFreshFileUpload(newRow, slotIndex);
  wireSaveButtonForSlot(newRow, slotIndex);
}

const focusUploadControl = (row) => row.querySelector(FOCUSABLE_UPLOAD_CONTROL)?.focus();

function showUploadBox(slotsContainer) {
  const rows = slotsContainer.getElementsByClassName('row-container');
  if (!rows.length) {
    return;
  }
  const hiddenRow = slotsContainer.querySelector(`.row-container.${CSS.escape(HIDDEN_CLASS)}`);
  const isSingleUploadBox = Boolean(slotsContainer.dataset.singleUploadBox);
  if (hiddenRow) {
    hiddenRow.classList.remove(HIDDEN_CLASS);
    focusUploadControl(hiddenRow);
  } else if (isSingleUploadBox) {
    focusUploadControl(rows[0]);
  } else {
    addUploadSlot(slotsContainer, rows);
  }
}

function hideEmptyUploadBoxOnceFilesAreUploaded() {
  document.querySelectorAll('.file-upload-slots[data-has-uploaded-files]').forEach((slotsContainer) => {
    const uploadRow = slotsContainer.querySelector('.row-container');
    const hasError = uploadRow?.querySelector('.govuk-error-message');
    if (uploadRow && !hasError) {
      uploadRow.classList.add(HIDDEN_CLASS);
    }
  });
}

function wireAddAnotherFileButtons() {
  document.querySelectorAll('.add-file-slot').forEach((addButton) => {
    addButton.addEventListener('click', (event) => {
      event.preventDefault();
      const slotsContainer = addButton.previousElementSibling;
      if (slotsContainer?.classList.contains('file-upload-slots')) {
        showUploadBox(slotsContainer);
      }
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  hideEmptyUploadBoxOnceFilesAreUploaded();
  wireAddAnotherFileButtons();
});
