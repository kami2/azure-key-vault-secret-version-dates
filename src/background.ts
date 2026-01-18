
// Background script to intercept Azure Key Vault requests

// console.log('Azure Secret Dates: Background script started.');

// Store tokens for URLs
const tokenMap = new Map<string, string>();
let latestToken: string | null = null;

chrome.webRequest.onBeforeSendHeaders.addListener(
    (details) => {
        if (details.url.includes('/versions') && details.url.includes('api-version')) {
            const authHeader = details.requestHeaders?.find(h => h.name.toLowerCase() === 'authorization');
            if (authHeader && authHeader.value) {
                tokenMap.set(details.requestId, authHeader.value);
                latestToken = authHeader.value; // Store globally for pagination
            }
        }
    },
    {
        urls: ["<all_urls>"]
    },
    ["requestHeaders", "extraHeaders"]
);

chrome.webRequest.onCompleted.addListener(
    (details) => {
        if (details.url.includes('/versions') && details.url.includes('api-version') && details.method === 'GET') {
            const token = tokenMap.get(details.requestId);
            
            if (token) {
                fetchData(details.url, token, details.tabId, false);
            }
            tokenMap.delete(details.requestId);
        }
    },
    {
        urls: ["<all_urls>"]
    }
);

// Listen for pagination requests from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'FETCH_NEXT_PAGE' && message.url) {
        if (latestToken) {
            fetchData(message.url, latestToken, sender.tab?.id || -1, true);
        }
    }
});

function fetchData(url: string, token: string, tabId: number, isNextPage: boolean) {
    fetch(url, {
        headers: {
            'Authorization': token
        }
    })
    .then(response => response.json())
    .then(data => {
        if (data && data.value && Array.isArray(data.value)) {
            if (tabId !== -1) {
                chrome.tabs.sendMessage(tabId, {
                    type: 'AZURE_SECRET_VERSIONS',
                    data: data.value,
                    nextLink: data.nextLink,
                    isNextPage: isNextPage,
                    url: url
                }).catch(() => {}); // Ignore errors if tab is closed
            }
        }
    })
    .catch(err => {
        console.error('Azure Secret Dates [BG]: Background fetch error', err);
    });
}
