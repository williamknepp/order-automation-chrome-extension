chrome.action.onClicked.addListener((tab) => {
  chrome.storage.local.set({ targetTabId: tab.id, targetTabUrl: tab.url }, () => {
    chrome.windows.create({
      url: 'popup.html',
      type: 'popup',
      width: 500,
      height: 500,
      focused: true
    });
  });
});
