const I = actor();
const config = require('../../../../../../config');

class ShareQuery {
  async fillShareQueryConfirmedForm() {
    await I.waitForContent(
      'Sharing this message with the other party',
      config.WaitForText,
    );

    await I.waitForVisible(
      'input[name="confirmed"]',
      config.WaitForText,
    );

    await I.checkOption('input[name="confirmed"]');

    await I.seeCheckboxIsChecked('input[name="confirmed"]');

    // Submit once to avoid duplicate navigation in WebKit.
    await I.click('Continue');

    await I.waitForFunction(() => !window.location.pathname.endsWith('/share-query'), config.WaitForText);
    await I.waitForVisible('#messageSubject', config.WaitForText);
  }
}

module.exports = ShareQuery;
