// Functions to get/set localStorage via page context injection
async function getLocalStorageViaInjection(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        let data = {};
        for (let i = 0; i < localStorage.length; i++) {
          let key = localStorage.key(i);
          data[key] = localStorage.getItem(key);
        }
        return data;
      }
    });
    return results[0].result;
  } catch (error) {
    console.error("Failed to inject localStorage getter:", error);
    throw error;
  }
}

async function setLocalStorageViaInjection(tabId, data) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: (data) => {
        for (const [key, value] of Object.entries(data)) {
          localStorage.setItem(key, value);
        }
        return true;
      },
      args: [data]
    });
    return true;
  } catch (error) {
    console.error("Failed to inject localStorage setter:", error);
    throw error;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "ping") {
    sendResponse({ pong: true });
    return;
  }

  if (msg.action === "getLocalStorage") {
    // Try direct access first, then fallback to injection
    try {
      console.log("Content script: Getting localStorage data (direct access)");
      let data = {};
      for (let i = 0; i < localStorage.length; i++) {
        let key = localStorage.key(i);
        data[key] = localStorage.getItem(key);
      }
      console.log(`Content script: Retrieved ${Object.keys(data).length} localStorage items`);
      sendResponse(data);
    } catch (error) {
      console.warn("Content script: Direct localStorage access failed, trying injection:", error);
      // Fallback to injection method
      getLocalStorageViaInjection(sender.tab.id)
        .then(data => {
          console.log(`Content script: Retrieved ${Object.keys(data).length} localStorage items via injection`);
          sendResponse(data);
        })
        .catch(injectError => {
          console.error("Content script: Failed to get localStorage via injection:", injectError);
          sendResponse({ error: injectError.message });
        });
    }
  }

  if (msg.action === "setLocalStorage") {
    // Try direct access first, then fallback to injection
    try {
      console.log("Content script: Setting localStorage data (direct access)");
      for (const [key, value] of Object.entries(msg.data)) {
        localStorage.setItem(key, value);
      }
      console.log(`Content script: Set ${Object.keys(msg.data).length} localStorage items`);
      location.reload();
      sendResponse({ done: true });
    } catch (error) {
      console.warn("Content script: Direct localStorage access failed, trying injection:", error);
      // Fallback to injection method
      setLocalStorageViaInjection(sender.tab.id, msg.data)
        .then(() => {
          console.log(`Content script: Set ${Object.keys(msg.data).length} localStorage items via injection`);
          // Reload the page after setting localStorage
          location.reload();
          sendResponse({ done: true });
        })
        .catch(injectError => {
          console.error("Content script: Failed to set localStorage via injection:", injectError);
          sendResponse({ error: injectError.message });
        });
    }
  }

  return true; // Needed for async sendResponse
});
