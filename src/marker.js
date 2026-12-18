// Runs only on sites the user marked, and only after the user allowed that site.
// It reads nothing from the page and sends one fixed message; the background decides
// what to show based on this tab's address and the stored labels.
chrome.runtime.sendMessage('show-marker').catch(function () {});
