const TOKEN_PROPERTY = 'ORGANIZER_REQUEST_TOKEN';
const SHEET_NAME = 'Organizer Requests';
const HEADERS = ['Request ID', 'Requested at', 'Username', 'Display name', 'Status'];

function doPost(e) {
  const expectedToken = PropertiesService.getScriptProperties().getProperty(TOKEN_PROPERTY);
  if (!expectedToken) return jsonResponse({ ok: false, error: 'not_configured' });
  if (!e || !e.postData || typeof e.postData.contents !== 'string') {
    return jsonResponse({ ok: false, error: 'invalid_request' });
  }

  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (error) {
    return jsonResponse({ ok: false, error: 'invalid_json' });
  }
  if (!data || data.token !== expectedToken) {
    return jsonResponse({ ok: false, error: 'unauthorized' });
  }
  if (
    typeof data.requestId !== 'string' || !data.requestId || data.requestId.length > 128 ||
    typeof data.requestedAt !== 'string' || !data.requestedAt || data.requestedAt.length > 40 ||
    typeof data.username !== 'string' || !data.username || data.username.length > 24 ||
    typeof data.displayName !== 'string' || !data.displayName || data.displayName.length > 24
  ) {
    return jsonResponse({ ok: false, error: 'invalid_request' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName(SHEET_NAME) || spreadsheet.insertSheet(SHEET_NAME);
    if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);

    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      const requestIds = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
      if (requestIds.some(row => row[0] === data.requestId)) {
        return jsonResponse({ ok: true, duplicate: true });
      }
    }

    sheet.appendRow([
      data.requestId,
      data.requestedAt,
      data.username,
      plainText(data.displayName),
      'pending',
    ]);
    return jsonResponse({ ok: true, duplicate: false });
  } finally {
    lock.releaseLock();
  }
}

function plainText(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
