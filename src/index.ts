
// Content script that handles UI updates

// console.log('Azure Secret Dates: Content script loaded.');

interface VersionData {
    id: string;
    created?: number;
    updated?: number;
    enabled?: boolean;
}

// Store the latest versions data
let versionMap = new Map<string, VersionData>();
let lastVersionsList: VersionData[] = [];
let hasData = false;
let nextLink: string | null = null;
let lastUrl = window.location.href;

// Listen for messages from the background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'AZURE_SECRET_VERSIONS') {
        const versions = message.data;
        const isNextPage = message.isNextPage;
        nextLink = message.nextLink;
        
        if (!isNextPage) {
            lastVersionsList = [];
            versionMap.clear();
        }
        
        versions.forEach((v: any) => {
            const parts = v.id.split('/');
            const versionId = parts[parts.length - 1];
            
            const data: VersionData = {
                id: versionId,
                created: v.attributes ? v.attributes.created : undefined,
                updated: v.attributes ? v.attributes.updated : undefined,
                enabled: v.attributes ? v.attributes.enabled : true
            };
            
            versionMap.set(versionId, data);
            lastVersionsList.push(data);
        });

        hasData = true;
        
        // Data changed, so we must render/update the table
        ensureViewAndRender();
        
        startObserver();
    }
});

function formatDate(timestamp?: number): string {
    if (!timestamp) return '-';
    return new Date(timestamp * 1000).toLocaleString();
}

let observer: MutationObserver | null = null;

function startObserver() {
    if (observer) return;
    
    observer = new MutationObserver((_mutations) => {
        checkUrlChange();
        
        // Only try to inject if we have data and the view is MISSING
        if (hasData && !document.getElementById('azure-secret-custom-view')) {
            ensureViewAndRender();
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
}

function checkUrlChange() {
    if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        
        // Reset state
        hasData = false;
        lastVersionsList = [];
        versionMap.clear();
        nextLink = null;
        
        // Remove existing view if present (to avoid showing stale data)
        const existingView = document.getElementById('azure-secret-custom-view');
        if (existingView) {
            existingView.remove();
        }
    }
}

function ensureViewAndRender() {
    let customView = document.getElementById('azure-secret-custom-view');
    
    if (!customView) {
        // View is missing, try to inject it
        const injected = injectCustomViewContainer();
        if (!injected) {
            return;
        }
        customView = document.getElementById('azure-secret-custom-view');
    }
    
    // If we have the view, render the content
    if (customView) {
        renderTableContent(customView);
    }
}

function injectCustomViewContainer(): boolean {
    let targetGrid: HTMLElement | null = null;
    
    // 1. Try to find grid by content (smart detection)
    for (let i = 0; i < Math.min(lastVersionsList.length, 5); i++) {
        const id = lastVersionsList[i].id;
        const xpath = `//*[contains(text(),'${id}')]`;
        try {
            const result = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
            const element = result.singleNodeValue as HTMLElement;
            
            if (element) {
                let current: HTMLElement | null = element;
                while (current && current !== document.body) {
                    if (current.getAttribute('role') === 'grid' || 
                        current.classList.contains('fxs-grid-content') || 
                        current.classList.contains('azc-grid-container')) {
                        
                        // Check visibility
                        if (current.offsetParent !== null) {
                            targetGrid = current;
                            break;
                        }
                    }
                    current = current.parentElement;
                }
            }
        } catch(e) {}
        if (targetGrid) break;
    }

    // 2. Fallback to generic selector, BUT only visible ones
    if (!targetGrid) {
        const grids = document.querySelectorAll('[role="grid"], .fxs-grid-content, .azc-grid-container');
        for (let i = 0; i < grids.length; i++) {
            const grid = grids[i] as HTMLElement;
            if (grid.offsetParent !== null) { // Check if visible
                targetGrid = grid;
                break;
            }
        }
    }

    if (!targetGrid) return false;

    const container = targetGrid.parentElement;
    if (!container) return false;

    const customView = document.createElement('div');
    customView.id = 'azure-secret-custom-view';
    customView.style.width = '100%';
    customView.style.height = '100%';
    customView.style.padding = '20px';
    customView.style.boxSizing = 'border-box';
    customView.style.backgroundColor = '#fff';
    customView.style.overflow = 'auto';
    customView.style.zIndex = '100'; 
    customView.style.position = 'relative';
    
    container.insertBefore(customView, targetGrid);
    targetGrid.style.setProperty('display', 'none', 'important');
    
    const toggleBtn = document.createElement('button');
    toggleBtn.textContent = 'Switch to Original View';
    toggleBtn.style.marginBottom = '10px';
    toggleBtn.style.padding = '6px 12px';
    toggleBtn.style.cursor = 'pointer';
    toggleBtn.style.backgroundColor = '#f0f0f0';
    toggleBtn.style.border = '1px solid #ccc';
    toggleBtn.style.zIndex = '101';
    toggleBtn.style.position = 'relative';
    
    toggleBtn.onclick = () => {
        if (targetGrid!.style.display === 'none') {
            targetGrid!.style.setProperty('display', 'block', 'important');
            customView!.style.display = 'none';
            toggleBtn.textContent = 'Switch to Custom View';
        } else {
            targetGrid!.style.setProperty('display', 'none', 'important');
            customView!.style.display = 'block';
            toggleBtn.textContent = 'Switch to Original View';
        }
    };
    
    container.insertBefore(toggleBtn, customView);
    return true;
}

function renderTableContent(container: HTMLElement) {
    // Clear current content
    container.innerHTML = '';

    // Create Table
    const table = document.createElement('table');
    table.style.width = '100%';
    table.style.borderCollapse = 'collapse';
    table.style.fontFamily = '"Segoe UI", "Segoe UI Web (West European)", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", sans-serif';
    table.style.fontSize = '13px';

    // Header
    const thead = document.createElement('thead');
    thead.innerHTML = `
        <tr style="border-bottom: 1px solid #ccc; text-align: left; background-color: #f8f8f8;">
            <th style="padding: 10px; font-weight: 600; color: #333;">Version</th>
            <th style="padding: 10px; font-weight: 600; color: #333;">Created Date</th>
        </tr>
    `;
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    
    // Sort by date descending
    const sortedList = [...lastVersionsList].sort((a, b) => (b.created || 0) - (a.created || 0));
    
    const currentVersion = sortedList.length > 0 ? sortedList[0] : null;
    const olderVersions = sortedList.length > 1 ? sortedList.slice(1) : [];

    // Helper to create row
    const createRow = (v: VersionData) => {
        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid #eee';
        
        let baseUrl = window.location.href.split('?')[0];
        if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
        const versionUrl = `${baseUrl}/${v.id}`;

        tr.innerHTML = `
            <td style="padding: 10px;">
                <a href="${versionUrl}" style="color: #0078d4; text-decoration: none; font-family: monospace;">${v.id}</a>
            </td>
            <td style="padding: 10px; color: #333;">
                ${formatDate(v.created)}
            </td>
        `;
        
        tr.onmouseenter = () => tr.style.backgroundColor = '#f3f2f1';
        tr.onmouseleave = () => tr.style.backgroundColor = 'transparent';
        return tr;
    };

    // Helper to create section header
    const createSectionHeader = (text: string) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td colspan="2" style="padding: 15px 10px 5px 10px; font-weight: 600; color: #666; font-size: 12px; text-transform: uppercase;">
                ${text}
            </td>
        `;
        return tr;
    };

    // Render Current Version
    if (currentVersion) {
        tbody.appendChild(createSectionHeader('Current Version'));
        tbody.appendChild(createRow(currentVersion));
    }

    // Render Older Versions
    if (olderVersions.length > 0) {
        tbody.appendChild(createSectionHeader('Older Versions'));
        olderVersions.forEach(v => {
            tbody.appendChild(createRow(v));
        });
    }

    table.appendChild(tbody);
    container.appendChild(table);
    
    // Load More Button
    if (nextLink) {
        const loadMoreContainer = document.createElement('div');
        loadMoreContainer.style.padding = '20px';
        loadMoreContainer.style.textAlign = 'center';
        
        const loadMoreBtn = document.createElement('button');
        loadMoreBtn.textContent = 'Load more';
        loadMoreBtn.style.padding = '8px 20px';
        loadMoreBtn.style.backgroundColor = '#0078d4';
        loadMoreBtn.style.color = 'white';
        loadMoreBtn.style.border = 'none';
        loadMoreBtn.style.borderRadius = '2px';
        loadMoreBtn.style.cursor = 'pointer';
        loadMoreBtn.style.fontWeight = '600';
        
        loadMoreBtn.onclick = () => {
            loadMoreBtn.textContent = 'Loading...';
            loadMoreBtn.disabled = true;
            chrome.runtime.sendMessage({
                type: 'FETCH_NEXT_PAGE',
                url: nextLink
            });
        };
        
        loadMoreContainer.appendChild(loadMoreBtn);
        container.appendChild(loadMoreContainer);
    }
}
