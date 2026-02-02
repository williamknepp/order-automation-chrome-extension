console.log("popup.js loaded");

const pdfUpload = document.getElementById("pdf-upload");
const processBtn = document.getElementById("process-btn");
const statusMessage = document.getElementById("status-message");
const resultsContainer = document.getElementById("results-container");
const uploadLabel = document.querySelector(".upload-label");

let file;
let targetTabId = null;
let targetTabUrl = null;
let selectedCustomer = null;
let debounceTimer;

// Retrieve target tab info from storage
chrome.storage.local.get(["targetTabId", "targetTabUrl"], function (result) {
  targetTabId = result.targetTabId;
  targetTabUrl = result.targetTabUrl;
  console.log(
    "Popup initialized. Target Tab ID:",
    targetTabId,
    "Target Tab URL:",
    targetTabUrl,
  );
  if (!targetTabId || !targetTabUrl) {
    statusMessage.textContent =
      "Error: Could not retrieve target tab information. Please reload the extension.";
  }
});

// Add a global click listener to hide the dropdown
document.addEventListener('click', (e) => {
    const resultsDropdown = document.getElementById('customer-results-dropdown');
    const searchInput = document.getElementById('customer-search');
    if (resultsDropdown && !resultsDropdown.contains(e.target) && e.target !== searchInput) {
        resultsDropdown.style.display = 'none';
    }
});

function handleCustomerSearch(e) {
    clearTimeout(debounceTimer);
    const searchTerm = e.target.value;
    const resultsDropdown = document.getElementById('customer-results-dropdown');

    if (searchTerm.length < 2) {
        resultsDropdown.innerHTML = '';
        resultsDropdown.style.display = 'none';
        return;
    }
    debounceTimer = setTimeout(() => {
        searchCustomers(searchTerm);
    }, 300);
}

async function searchCustomers(searchTerm) {
    if (!targetTabId) {
        console.error("No target tab ID for customer search");
        return;
    }

    chrome.scripting.executeScript({
        target: { tabId: targetTabId },
        files: ["content.js"]
    }, () => {
        if (chrome.runtime.lastError) {
            console.error("Error injecting script for customer search:", chrome.runtime.lastError.message);
            const resultsDropdown = document.getElementById('customer-results-dropdown');
            resultsDropdown.innerHTML = `<div class="result-item">Error: Could not connect to the page. ${chrome.runtime.lastError.message}</div>`;
            resultsDropdown.style.display = 'block';
            return;
        }

        chrome.tabs.sendMessage(targetTabId, { action: "get_session_data" }, async (response) => {
            if (chrome.runtime.lastError || !response || !response.authToken || !response.instanceIdentifier) {
                console.error("Could not get session data for customer search:", chrome.runtime.lastError?.message);
                const resultsDropdown = document.getElementById('customer-results-dropdown');
                resultsDropdown.innerHTML = `<div class="result-item">Could not get session data. Is the tab on the correct McLeod page?</div>`;
                resultsDropdown.style.display = 'block';
                return;
            }

            const { authToken, instanceIdentifier } = response;

            try {
                const fetchResponse = await fetch("https://tms-reif.mcleodhosted.com:5695/mcleod-api-lme/lme/ar/customer", {
                    method: "PATCH",
                    headers: {
                        "accept": "application/json",
                        "authorization": `Bearer ${authToken}`,
                        "content-type": "application/json",
                        "x-client-id": instanceIdentifier,
                    },
                    body: JSON.stringify({
                        lm_search: searchTerm,
                        _field_list: {
                            layoutName: "lme/ar/CustomerLookup",
                            extraFields: "lme/dispatch/order-customer"
                        }
                    }),
                    credentials: "include"
                });

                if (!fetchResponse.ok) {
                    throw new Error(`API error! status: ${fetchResponse.status}`);
                }

                const data = await fetchResponse.json();
                renderCustomerResults(data.data);
            } catch (error) {
                console.error("Error searching customers:", error);
                const resultsDropdown = document.getElementById('customer-results-dropdown');
                resultsDropdown.innerHTML = '<div class="result-item">Error fetching results.</div>';
                resultsDropdown.style.display = 'block';
            }
        });
    });
}

function renderCustomerResults(customers) {
    const resultsDropdown = document.getElementById('customer-results-dropdown');
    resultsDropdown.innerHTML = '';

    if (!customers || customers.length === 0) {
        resultsDropdown.innerHTML = '<div class="result-item">No customers found.</div>';
        resultsDropdown.style.display = 'block';
        return;
    }

    customers.forEach(customer => {
        const item = document.createElement('div');
        item.classList.add('result-item');
        item.innerHTML = `
            <div class="customer-name">${customer.name}</div>
            <div class="customer-details">${customer.address1 || ''}, ${customer.city || ''}</div>
        `;
        item.addEventListener('click', () => {
            selectedCustomer = customer;
            document.getElementById('customer-search').value = customer.name;
            resultsDropdown.innerHTML = '';
            resultsDropdown.style.display = 'none';
            console.log("Selected customer:", selectedCustomer);

            document.querySelectorAll('.fill-data-btn').forEach(btn => {
                btn.disabled = false;
            });
        });
        resultsDropdown.appendChild(item);
    });

    resultsDropdown.style.display = 'block';
}

pdfUpload.addEventListener("change", (e) => {
  file = e.target.files[0];
  if (file) {
    uploadLabel.textContent = file.name;
  } else {
    uploadLabel.textContent = "Choose PDF";
  }
});

processBtn.addEventListener("click", async () => {
  if (!file) {
    statusMessage.textContent = "Please select a PDF file.";
    return;
  }

  statusMessage.textContent = "Uploading...";
  resultsContainer.innerHTML = "";
  selectedCustomer = null;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const response = await fetch("http://127.0.0.1:8000/process", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    const { job_id } = data;

    statusMessage.textContent = "Processing...";
    pollForResult(job_id);
  } catch (error) {
    console.error("Error processing PDF:", error);
    statusMessage.textContent =
      "Error processing PDF. See console for details.";
  }
});

async function triggerFieldFilling(loadStops) {
  console.log("triggerFieldFilling called for", loadStops.length, "delivery stops.");
  const expectedTargetUrl = "https://tms-reif.mcleodhosted.com:5695/lme/dispatch/Orders?mode=add";

  if (!targetTabId || !targetTabUrl || !targetTabUrl.startsWith(expectedTargetUrl)) {
    statusMessage.textContent = `Please navigate to the correct 'Add Order' page to fill data.`;
    return;
  }

  if (!selectedCustomer) {
    statusMessage.textContent = "Error: Please select a customer before filling data.";
    return;
  }

  const pickupAddress = loadStops[0]?.pickup_address;
  if (!pickupAddress) {
      statusMessage.textContent = "Error: Pickup address not found in the order data.";
      return;
  }
  
  const sendMessage = (payload) => new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(targetTabId, payload, (response) => {
          if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
          } else if (response && response.status === 'success') {
              resolve(response);
          } else {
              reject(new Error(response?.error || `Unknown error from content script for action: ${payload.action}`));
          }
      });
  });

  try {
    await new Promise((resolve, reject) => {
      chrome.scripting.executeScript({ target: { tabId: targetTabId }, files: ["content.js"] }, () => {
        chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve();
      });
    });

    statusMessage.textContent = "Filling customer field...";
    await sendMessage({ action: 'fill_customer_field', customerName: selectedCustomer.name });
    
    statusMessage.textContent = "Filling pickup information...";
    await sendMessage({ 
        action: 'fill_pickup_fields', 
        pickupAddress: pickupAddress,
        arriveEarly: "01/23/2026 0700",
        arriveLate: "01/23/2026 1400"
    });

    statusMessage.textContent = "Fetching delivery locations...";
    const sessionData = await new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(targetTabId, { action: "get_session_data" }, (response) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else if (response && response.authToken) resolve(response);
            else reject(new Error("Could not retrieve session data."));
        });
    });
    const { authToken, instanceIdentifier } = sessionData;

    const fetchPromises = loadStops.map(async (stop) => {
        const textSearch = `pr ${stop.store_number}`;
        const res = await fetch("https://tms-reif.mcleodhosted.com:5695/mcleod-api-lme/dispatch/location-suggestion", {
            method: "PATCH",
            headers: { "accept": "application/json", "authorization": `Bearer ${authToken}`, "content-type": "application/json", "x-client-id": instanceIdentifier },
            body: JSON.stringify({ text_search: textSearch, filter_owner: false, lme_search: true, _field_list: { layoutName: "lme/dispatch/LocationLucene" } }),
            credentials: "include",
        });
        if (!res.ok) throw new Error(`HTTP error fetching location! status: ${res.status}`);
        const data = await res.json();
        const matchedLocation = data.data.find(e => e.id.toLowerCase() === textSearch.toLowerCase());
        if (!matchedLocation) throw new Error(`No matching location for search: ${textSearch}`);
        const fullAddress = `${matchedLocation.name}, ${matchedLocation.address1}, ${matchedLocation.city_name}, ${matchedLocation.state} ${matchedLocation.zip_code}`;
        return { stop, fullAddress, matchedLocation };
    });

    const results = await Promise.all(fetchPromises);
    statusMessage.textContent = "All location data fetched. Automating fields...";
    
    const clicksNeeded = loadStops.length > 1 ? loadStops.length - 1 : 0;
    if (clicksNeeded > 0) {
        await sendMessage({ action: "click_add_stop_button", clicks: clicksNeeded, expectedCount: loadStops.length });
    }

    const fullAddresses = results.map(r => r.fullAddress);
    await sendMessage({ action: "fill_location_fields", fullAddresses });

    statusMessage.textContent = "Filling schedule fields...";
    await sendMessage({ action: "fill_schedule_fields", arriveEarly: "01/23/2026 0700", arriveLate: "01/23/2026 1400", stopCount: loadStops.length });

    statusMessage.textContent = "Filling detail fields...";
    const detailFieldsData = results.map(r => ({
        locationCode: r.matchedLocation.id,
        locationName: r.matchedLocation.name,
        address1: r.matchedLocation.address1,
        address2: r.matchedLocation.address2 || "",
        cityStateZip: `${r.matchedLocation.city_name}, ${r.matchedLocation.state} ${r.matchedLocation.zip_code}`
    }));
    await sendMessage({ action: "fill_detail_fields", detailFieldsData });

    statusMessage.textContent = "Filling reference numbers...";
    await sendMessage({ action: 'fill_reference_fields', stops: loadStops });

    statusMessage.textContent = "Automation complete!";
    console.log("All fields filled successfully.");

  } catch (error) {
    statusMessage.textContent = `Automation failed: ${error.message}`;
    console.error("Field filling automation failed:", error);
  }
}

function pollForResult(jobId) {
  const interval = setInterval(async () => {
    try {
      const response = await fetch(`http://127.0.0.1:8000/status/${jobId}`);
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      const data = await response.json();
      if (data.status === "completed") {
        clearInterval(interval);
        statusMessage.textContent = "Processing complete!";
        displayResults(data.data);
      }
    } catch (error) {
      clearInterval(interval);
      console.error("Error polling for results:", error);
      statusMessage.textContent = "Error polling for results. See console for details.";
    }
  }, 5000);
}

function displayResults(data) {
  resultsContainer.innerHTML = "";
  selectedCustomer = null;

  const customerSearchContainer = document.createElement('div');
  customerSearchContainer.className = 'customer-search-container';
  const customerSearchLabel = document.createElement('label');
  customerSearchLabel.setAttribute('for', 'customer-search');
  customerSearchLabel.textContent = 'Customer:';
  const customerSearchInput = document.createElement('input');
  customerSearchInput.type = 'text';
  customerSearchInput.id = 'customer-search';
  customerSearchInput.placeholder = 'Search for a customer...';
  const customerResultsDropdown = document.createElement('div');
  customerResultsDropdown.id = 'customer-results-dropdown';
  customerSearchContainer.appendChild(customerSearchLabel);
  customerSearchContainer.appendChild(customerSearchInput);
  customerSearchContainer.appendChild(customerResultsDropdown);
  resultsContainer.appendChild(customerSearchContainer);
  customerSearchInput.addEventListener('input', handleCustomerSearch);

  const { orders } = data;
  if (!orders || orders.length === 0) {
    resultsContainer.innerHTML += "<p>No orders found.</p>";
    return;
  }

  const ordersByLoad = orders.reduce((acc, order) => {
    (acc[order.load] = acc[order.load] || []).push(order);
    return acc;
  }, {});

  for (const loadNumber in ordersByLoad) {
    const loadStops = ordersByLoad[loadNumber];
    const detailsElement = document.createElement("details");
    detailsElement.classList.add("order-group");
    const summaryElement = document.createElement("summary");
    const summaryContent = document.createElement("div");
    summaryContent.style.display = "flex";
    summaryContent.style.justifyContent = "space-between";
    summaryContent.style.alignItems = "center";
    summaryContent.style.width = "100%";
    const summaryText = document.createElement("span");
    summaryText.textContent = `Order: ${loadNumber} (${loadStops.length} stops)`;
    summaryContent.appendChild(summaryText);

    const fillDataBtn = document.createElement("button");
    fillDataBtn.textContent = "Fill Data";
    fillDataBtn.classList.add("fill-data-btn");
    fillDataBtn.disabled = true;
    fillDataBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerFieldFilling(loadStops);
    });
    summaryContent.appendChild(fillDataBtn);
    summaryElement.appendChild(summaryContent);
    detailsElement.appendChild(summaryElement);

    const orderDetailsDiv = document.createElement("div");
    orderDetailsDiv.classList.add("order-details");
    loadStops.forEach((stop, index) => {
      const stopDiv = document.createElement("div");
      stopDiv.classList.add("stop-item");
      for (const key in stop) {
        const label = document.createElement("label");
        label.textContent = `${key.replace(/_/g, " ")}:`;
        const input = document.createElement("input");
        input.type = "text";
        input.value = stop[key];
        input.classList.add("editable-field");
        stopDiv.appendChild(label);
        stopDiv.appendChild(input);
      }
      orderDetailsDiv.appendChild(stopDiv);
    });
    detailsElement.appendChild(orderDetailsDiv);
    resultsContainer.appendChild(detailsElement);
  }
}
