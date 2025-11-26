const sourceInput = document.getElementById("sourceInput");
const targetInput = document.getElementById("targetInput");
const cloneBtn = document.getElementById("cloneBtn");
const errorMsg = document.getElementById("errorMsg");

function showError(msg) {
  errorMsg.textContent = msg;
}

function clearError() {
  errorMsg.textContent = "";
}

async function findTabByUrl(url) {
  const tabs = await chrome.tabs.query({});
  return tabs.find((tab) => tab.url && tab.url.startsWith(url));
}

async function ensureContentScriptLoaded(tabId) {
  try {
    // Try to ping the content script
    await chrome.tabs.sendMessage(tabId, { action: "ping" });
    return true;
  } catch (error) {
    try {
      // Inject the content script
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ["content_script.js"]
      });

      // Verify the injection worked by pinging again
      await chrome.tabs.sendMessage(tabId, { action: "ping" });
      return true;
    } catch (injectError) {
      return false;
    }
  }
}

cloneBtn.addEventListener("click", async () => {
  clearError();
  try {
    const sourceUrl = sourceInput.value.trim();
    const targetUrl = targetInput.value.trim();

    const sourceTab = await findTabByUrl(sourceUrl);
    const targetTab = await findTabByUrl(targetUrl);

    if (!sourceTab || !targetTab) {
      showError(
        `Please make sure both tabs are open:\n- Source: ${sourceUrl}\n- Target: ${targetUrl}`
      );
      return;
    }

    const sourceDomain = new URL(sourceUrl).hostname;
    const targetDomain = new URL(targetUrl).hostname;

    // Ensure content scripts are loaded on both tabs
    const sourceScriptLoaded = await ensureContentScriptLoaded(sourceTab.id);
    const targetScriptLoaded = await ensureContentScriptLoaded(targetTab.id);

    if (!sourceScriptLoaded) {
      showError("Failed to load content script on source tab. Please refresh the source tab and try again.");
      return;
    }

    if (!targetScriptLoaded) {
      showError("Failed to load content script on target tab. Please refresh the target tab and try again.");
      return;
    }

    const cookies = await chrome.cookies.getAll({ domain: sourceDomain });

    chrome.tabs.sendMessage(
      sourceTab.id,
      { action: "getLocalStorage" },
      async (localStorageData) => {
        if (chrome.runtime.lastError) {
          console.error("Runtime error getting localStorage:", chrome.runtime.lastError);
          showError("Failed to get localStorage from source tab: " + chrome.runtime.lastError.message);
          return;
        }

        if (localStorageData && localStorageData.error) {
          console.error("Content script error getting localStorage:", localStorageData.error);
          showError("Failed to access localStorage in source tab: " + localStorageData.error);
          return;
        }

        try {
          let failedCookies = [];
          for (let cookie of cookies) {
            try {
              // Construct proper URL for target domain
              const targetUrlObj = new URL(targetUrl);
              const cookieUrl = `${targetUrlObj.protocol}//${targetUrlObj.hostname}${cookie.path}`;

              await chrome.cookies.set({
                url: cookieUrl,
                name: cookie.name,
                value: cookie.value,
                path: cookie.path,
                secure: targetUrlObj.protocol === 'https:', // Use secure flag based on target protocol
                httpOnly: cookie.httpOnly,
                sameSite: cookie.sameSite,
                domain: targetUrlObj.hostname, // Set domain explicitly
              });
            } catch (err) {
              console.error(`Failed to set cookie ${cookie.name}:`, err);
              failedCookies.push(cookie.name);
            }
          }
          if (failedCookies.length > 0) {
            showError(
              `Some cookies could not be cloned (${failedCookies.length}/${cookies.length}): ${failedCookies.join(", ")}`
            );
          }
        } catch (err) {
          showError("Failed to set cookie: " + err.message);
        }
        chrome.tabs.sendMessage(
          targetTab.id,
          { action: "setLocalStorage", data: localStorageData },
          (response) => {
            if (chrome.runtime.lastError) {
              console.error("Runtime error setting localStorage:", chrome.runtime.lastError);
              showError("Failed to set localStorage for target tab: " + chrome.runtime.lastError.message);
              return;
            }

            if (response && response.error) {
              console.error("Content script error setting localStorage:", response.error);
              showError("Failed to set localStorage in target tab: " + response.error);
              return;
            }

            showError(
              `Successfully cloned cookies & localStorage from ${sourceDomain} to ${targetDomain}`
            );
          }
        );
      }
    );
  } catch (e) {
    showError("Error: " + e.message);
  }
});
