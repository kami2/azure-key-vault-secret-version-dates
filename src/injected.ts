
// Function to be injected into the Main World to intercept XHR and Fetch
(function() {
    console.log('Azure Secret Dates: Interceptor script starting... (Broad Logging Mode)');

    const XHR = XMLHttpRequest.prototype;
    const open = XHR.open;
    const send = XHR.send;

    interface CustomXMLHttpRequest extends XMLHttpRequest {
        _url?: string;
    }

    // @ts-ignore
    XHR.open = function(method: string, url: string) {
        (this as CustomXMLHttpRequest)._url = url;
        return open.apply(this, arguments as any);
    };

    // @ts-ignore
    XHR.send = function(postData: any) {
        this.addEventListener('load', function() {
            const xhr = this as CustomXMLHttpRequest;
            const url = xhr._url || '';
            
            // Filter out noise (telemetry, static assets)
            if (!url.match(/\.(js|css|png|svg|woff2)$/) && !url.includes('dc.services.visualstudio.com')) {
                
                // Log interesting requests
                if (url.includes('management.azure.com') || url.includes('vault.azure.net') || url.includes('/api/invoke')) {
                    // console.log('Azure Secret Dates: XHR captured:', url);
                    
                    // Check for secrets/versions in URL
                    if (url.includes('/versions')) {
                        console.log('Azure Secret Dates: !!! POTENTIAL MATCH (XHR) !!!', url);
                        try {
                            const response = JSON.parse(xhr.responseText);
                            console.log('Azure Secret Dates: Response keys:', Object.keys(response));
                            if (response.value) {
                                console.log('Azure Secret Dates: Found .value with length:', response.value.length);
                                window.postMessage({ type: 'AZURE_SECRET_VERSIONS', data: response.value, url: url }, '*');
                            }
                        } catch(e) { console.error('Parse error', e); }
                    }
                    
                    // Check for Batch
                    if (url.includes('/batch')) {
                        try {
                            const response = JSON.parse(xhr.responseText);
                            if (response.responses) {
                                console.log('Azure Secret Dates: Checking Batch (XHR), responses:', response.responses.length);
                                response.responses.forEach((res: any, idx: number) => {
                                    if (res.content && res.content.value) {
                                        // Heuristic: check if items have 'id' with 'secrets'
                                        const first = res.content.value[0];
                                        if (first && first.id && typeof first.id === 'string' && first.id.includes('/secrets/')) {
                                            console.log(`Azure Secret Dates: Batch response [${idx}] looks like secrets!`);
                                            window.postMessage({ type: 'AZURE_SECRET_VERSIONS', data: res.content.value, url: url }, '*');
                                        }
                                    }
                                });
                            }
                        } catch(e) {}
                    }
                }
            }
        });
        return send.apply(this, arguments as any);
    };

    // --- Patch Fetch ---
    const originalFetch = window.fetch;
    window.fetch = async function(...args) {
        const [resource, config] = args;
        const response = await originalFetch.apply(this, args);
        const url = typeof resource === 'string' ? resource : (resource instanceof Request ? resource.url : '');

        if (!url.match(/\.(js|css|png|svg|woff2)$/) && !url.includes('dc.services.visualstudio.com')) {
            if (url.includes('management.azure.com') || url.includes('vault.azure.net') || url.includes('/api/invoke')) {
                // console.log('Azure Secret Dates: Fetch captured:', url);

                if (url.includes('/versions')) {
                    console.log('Azure Secret Dates: !!! POTENTIAL MATCH (Fetch) !!!', url);
                    const clone = response.clone();
                    try {
                        const data = await clone.json();
                        if (data.value) {
                            console.log('Azure Secret Dates: Found .value with length:', data.value.length);
                            window.postMessage({ type: 'AZURE_SECRET_VERSIONS', data: data.value, url: url }, '*');
                        }
                    } catch(e) {}
                }
                
                if (url.includes('/batch')) {
                    const clone = response.clone();
                    try {
                        const data = await clone.json();
                        if (data.responses) {
                            console.log('Azure Secret Dates: Checking Batch (Fetch), responses:', data.responses.length);
                            data.responses.forEach((res: any, idx: number) => {
                                if (res.content && res.content.value) {
                                    const first = res.content.value[0];
                                    if (first && first.id && typeof first.id === 'string' && first.id.includes('/secrets/')) {
                                        console.log(`Azure Secret Dates: Batch response [${idx}] looks like secrets!`);
                                        window.postMessage({ type: 'AZURE_SECRET_VERSIONS', data: res.content.value, url: url }, '*');
                                    }
                                }
                            });
                        }
                    } catch(e) {}
                }
            }
        }
        return response;
    };
})();
