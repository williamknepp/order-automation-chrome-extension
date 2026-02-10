console.log("popup.js loaded");

document.addEventListener("DOMContentLoaded", fetchDocuments);

async function fetchDocuments() {
  const listContainer = document.getElementById("document-list-container");
  try {
    statusMessage.textContent = "Fetching document list...";
    const response = await fetch("http://127.0.0.1:8000/documents");
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const documents = await response.json();
    renderDocumentList(documents);
    statusMessage.textContent = "Select a document or upload a new one.";
  } catch (error) {
    console.error("Error fetching documents:", error);
    if (listContainer)
      listContainer.innerHTML = `<p style="color: red;">Could not load document list.</p>`;
    statusMessage.textContent = "Failed to load documents.";
  }
}

function renderDocumentList(documents) {
  const listContainer = document.getElementById("document-list-container");
  if (!listContainer) return;

  listContainer.innerHTML = ""; // Clear "Loading..." message
  const header = document.createElement("h4");
  header.textContent = "Processed Documents";
  listContainer.appendChild(header);

  if (!documents || documents.length === 0) {
    listContainer.innerHTML += "<p>No processed documents found.</p>";
    return;
  }

  const docList = document.createElement("div");
  docList.className = "document-list";
  documents.forEach((doc) => {
    const item = document.createElement("div");
    item.className = "document-item";
    // Wrapper for filename and delete button to allow flexbox layout
    const itemContent = document.createElement("span");
    itemContent.textContent = doc.filename;
    itemContent.addEventListener("click", () =>
      handleDocumentClick(doc.job_id),
    );
    itemContent.style.flexGrow = "1"; // Make filename take available space

    const deleteButton = document.createElement("button");
    deleteButton.textContent = "X"; // Or a trash icon
    deleteButton.className = "delete-document-btn";
    deleteButton.addEventListener("click", (e) => {
      e.stopPropagation(); // Prevent document item click from firing
      handleDeleteDocument(doc.job_id, doc.filename);
    });

    item.appendChild(itemContent);
    item.appendChild(deleteButton);
    docList.appendChild(item);
  });
  listContainer.appendChild(docList);
}

async function handleDocumentClick(jobId) {
  try {
    statusMessage.textContent = `Fetching data for job...`;
    resultsContainer.innerHTML = "";
    selectedCustomer = null;

    const response = await fetch(`http://127.0.0.1:8000/data/${jobId}`);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();

    statusMessage.textContent = "Data loaded. Ready to fill.";
    displayResults(data, jobId); // The existing function to show results
  } catch (error) {
    console.error("Error fetching data for job:", error);
    statusMessage.textContent = `Error fetching data: ${error.message}`;
  }
}

async function handleDeleteDocument(jobId, filename) {
  if (
    !confirm(
      `Are you sure you want to delete "${filename}"? This action cannot be undone.`,
    )
  ) {
    return;
  }

  try {
    statusMessage.textContent = `Deleting document "${filename}"...`;
    const response = await fetch(`http://127.0.0.1:8000/documents/${jobId}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    statusMessage.textContent = `Document "${filename}" deleted.`;
    fetchDocuments(); // Refresh the list
    resultsContainer.innerHTML = ""; // Clear current results if any were displayed
  } catch (error) {
    console.error("Error deleting document:", error);
    statusMessage.textContent = `Error deleting "${filename}": ${error.message}`;
  }
}

async function handleSaveData(jobId) {
  statusMessage.textContent = "Saving changes...";
  try {
    const ordersToSave = [];
    const orderGroups = document.querySelectorAll(".order-group"); // details elements

    orderGroups.forEach((orderGroup) => {
      const stopItems = orderGroup.querySelectorAll(".stop-item");

      stopItems.forEach((stopItem) => {
        const orderItem = {};
        const editableFields = stopItem.querySelectorAll(".editable-field");
        editableFields.forEach((field) => {
          const label = field.previousElementSibling; // Assuming label is the previous sibling
          if (label) {
            const key = label.textContent
              .trim()
              .toLowerCase()
              .replace(/ /g, "_")
              .replace(/:$/, "");
            orderItem[key] = field.value;
          }
        });
        const requiredFields = [
          "load",
          "store_number",
          "po_number",
          "account",
          "pickup_address",
          "destination",
        ];
        const missing = requiredFields.filter((f) => !(f in orderItem));
        if (missing.length > 0) {
          throw new Error(
            `Missing required fields for an order item: ${missing.join(", ")}`,
          );
        }
        ordersToSave.push(orderItem);
      });
    });

    const response = await fetch(`http://127.0.0.1:8000/data/${jobId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ orders: ordersToSave }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    statusMessage.textContent = "Changes saved successfully!";
    resultsContainer.innerHTML = "";
    fetchDocuments();
  } catch (error) {
    console.error("Error saving data:", error);
    statusMessage.textContent = `Error saving changes: ${error.message}`;
  }
}

const pdfUpload = document.getElementById("pdf-upload");
const numPagesInput = document.getElementById("num-pages"); // Get the num-pages input
const processBtn = document.getElementById("process-btn");
const statusMessage = document.getElementById("status-message");
const resultsContainer = document.getElementById("results-container");
const uploadLabel = document.querySelector(".upload-label");

let file;
let targetTabId = null;
let targetTabUrl = null;
let selectedCustomer = null;
let selectedCommodity = null;
let selectedEquipmentType = null; // New global variable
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
document.addEventListener("click", (e) => {
  const customerResultsDropdown = document.getElementById("customer-results-dropdown");
  const commodityResultsDropdown = document.getElementById("commodity-results-dropdown");
  const equipmentTypeResultsDropdown = document.getElementById("equipment-type-results-dropdown"); // New dropdown

  const searchInput = document.getElementById("customer-search");
  const commoditySearchInput = document.getElementById("commodity-search");
  const equipmentTypeSearchInput = document.getElementById("equipment-type-search"); // New search input

  if (customerResultsDropdown && !customerResultsDropdown.contains(e.target) && e.target !== searchInput) {
    customerResultsDropdown.style.display = "none";
  }
  if (commodityResultsDropdown && !commodityResultsDropdown.contains(e.target) && e.target !== commoditySearchInput) {
    commodityResultsDropdown.style.display = "none";
  }
  if (equipmentTypeResultsDropdown && !equipmentTypeResultsDropdown.contains(e.target) && e.target !== equipmentTypeSearchInput) { // New dropdown check
    equipmentTypeResultsDropdown.style.display = "none";
  }
});

function handleCustomerSearch(e) {
  clearTimeout(debounceTimer);
  const searchTerm = e.target.value;
  const resultsDropdown = document.getElementById("customer-results-dropdown");

  if (searchTerm.length < 2) {
    resultsDropdown.innerHTML = "";
    resultsDropdown.style.display = "none";
    return;
  }
  debounceTimer = setTimeout(() => {
    searchCustomers(searchTerm);
  }, 300);
}

function handleCommoditySearch(e) {
  clearTimeout(debounceTimer);
  const searchTerm = e.target.value;
  const resultsDropdown = document.getElementById("commodity-results-dropdown");

  if (searchTerm.length < 2) {
    resultsDropdown.innerHTML = "";
    resultsDropdown.style.display = "none";
    return;
  }
  debounceTimer = setTimeout(() => {
    searchCommodities(searchTerm);
  }, 300);
}

function handleEquipmentTypeSearch(e) { // New function
  clearTimeout(debounceTimer);
  const searchTerm = e.target.value;
  const resultsDropdown = document.getElementById("equipment-type-results-dropdown");

  if (searchTerm.length < 2) {
    resultsDropdown.innerHTML = "";
    resultsDropdown.style.display = "none";
    return;
  }
  debounceTimer = setTimeout(() => {
    searchEquipmentTypes(searchTerm);
  }, 300);
}

async function searchCustomers(searchTerm) {
  if (!targetTabId) {
    console.error("No target tab ID for customer search");
    return;
  }

  chrome.scripting.executeScript(
    {
      target: { tabId: targetTabId },
      files: ["content.js"],
    },
    () => {
      if (chrome.runtime.lastError) {
        console.error(
          "Error injecting script for customer search:",
          chrome.runtime.lastError.message,
        );
        const resultsDropdown = document.getElementById(
          "customer-results-dropdown",
        );
        resultsDropdown.innerHTML = `<div class="result-item">Error: Could not connect to the page. ${chrome.runtime.lastError.message}</div>`;
        resultsDropdown.style.display = "block";
        return;
      }

      chrome.tabs.sendMessage(
        targetTabId,
        { action: "get_session_data" },
        async (response) => {
          if (
            chrome.runtime.lastError ||
            !response ||
            !response.authToken ||
            !response.instanceIdentifier
          ) {
            console.error(
              "Could not get session data for customer search:",
              chrome.runtime.lastError?.message,
            );
            const resultsDropdown = document.getElementById(
              "customer-results-dropdown",
            );
            resultsDropdown.innerHTML = `<div class="result-item">Could not get session data. Is the tab on the correct McLeod page?</div>`;
            resultsDropdown.style.display = "block";
            return;
          }

          const { authToken, instanceIdentifier } = response;

          try {
            const fetchResponse = await fetch(
              "https://tms-reif.mcleodhosted.com:5695/mcleod-api-lme/lme/ar/customer",
              {
                method: "PATCH",
                headers: {
                  accept: "application/json",
                  authorization: `Bearer ${authToken}`,
                  "content-type": "application/json",
                  "x-client-id": instanceIdentifier,
                },
                body: JSON.stringify({
                  lm_search: searchTerm,
                  _field_list: {
                    layoutName: "lme/ar/CustomerLookup",
                    extraFields: "lme/dispatch/order-customer",
                  },
                }),
                credentials: "include",
              },
            );

            if (!fetchResponse.ok) {
              throw new Error(`API error! status: ${fetchResponse.status}`);
            }

            const data = await fetchResponse.json();
            renderCustomerResults(data.data);
          } catch (error) {
            console.error("Error searching customers:", error);
            const resultsDropdown = document.getElementById(
              "customer-results-dropdown",
            );
            resultsDropdown.innerHTML =
              '<div class="result-item">Error fetching results.</div>';
            resultsDropdown.style.display = "block";
          }
        },
      );
    },
  );
}

async function searchCommodities(searchTerm) {
  if (!targetTabId) {
    console.error("No target tab ID for commodity search");
    return;
  }

  chrome.scripting.executeScript(
    {
      target: { tabId: targetTabId },
      files: ["content.js"],
    },
    () => {
      if (chrome.runtime.lastError) {
        console.error(
          "Error injecting script for commodity search:",
          chrome.runtime.lastError.message,
        );
        const resultsDropdown = document.getElementById(
          "commodity-results-dropdown",
        );
        resultsDropdown.innerHTML = `<div class="result-item">Error: Could not connect to the page. ${chrome.runtime.lastError.message}</div>`;
        resultsDropdown.style.display = "block";
        return;
      }

      chrome.tabs.sendMessage(
        targetTabId,
        { action: "get_session_data" },
        async (response) => {
          if (
            chrome.runtime.lastError ||
            !response ||
            !response.authToken ||
            !response.instanceIdentifier
          ) {
            console.error(
              "Could not get session data for commodity search:",
              chrome.runtime.lastError?.message,
            );
            const resultsDropdown = document.getElementById(
              "commodity-results-dropdown",
            );
            resultsDropdown.innerHTML = `<div class="result-item">Could not get session data. Is the tab on the correct McLeod page?</div>`;
            resultsDropdown.style.display = "block";
            return;
          }

          const { authToken, instanceIdentifier } = response;

          try {
            const fetchResponse = await fetch(
              "https://tms-reif.mcleodhosted.com:5695/mcleod-api-lme/lme/dispatch/commodity",
              {
                method: "PATCH",
                headers: {
                  accept: "application/json",
                  authorization: `Bearer ${authToken}`,
                  "content-type": "application/json",
                  "x-client-id": instanceIdentifier,
                },
                body: JSON.stringify({
                  search: searchTerm,
                  _field_list: {
                    layoutName: "lme/dispatch/CommodityQuickInfo",
                  },
                }),
                credentials: "include",
              },
            );

            if (!fetchResponse.ok) {
              throw new Error(`API error! status: ${fetchResponse.status}`);
            }

            const data = await fetchResponse.json();
            renderCommodityResults(data.data);
          } catch (error) {
            console.error("Error searching commodities:", error);
            const resultsDropdown = document.getElementById(
              "commodity-results-dropdown",
            );
            resultsDropdown.innerHTML =
              '<div class="result-item">Error fetching results.</div>';
            resultsDropdown.style.display = "block";
          }
        },
      );
    },
  );
}

async function searchEquipmentTypes(searchTerm) {
  if (!targetTabId) {
    console.error("No target tab ID for equipment type search");
    return;
  }

  chrome.scripting.executeScript(
    {
      target: { tabId: targetTabId },
      files: ["content.js"],
    },
    () => {
      if (chrome.runtime.lastError) {
        console.error(
          "Error injecting script for equipment type search:",
          chrome.runtime.lastError.message,
        );
        const resultsDropdown = document.getElementById(
          "equipment-type-results-dropdown",
        );
        resultsDropdown.innerHTML = `<div class="result-item">Error: Could not connect to the page. ${chrome.runtime.lastError.message}</div>`;
        resultsDropdown.style.display = "block";
        return;
      }

      chrome.tabs.sendMessage(
        targetTabId,
        { action: "get_session_data" },
        async (response) => {
          if (
            chrome.runtime.lastError ||
            !response ||
            !response.authToken ||
            !response.instanceIdentifier
          ) {
            console.error(
              "Could not get session data for equipment type search:",
              chrome.runtime.lastError?.message,
            );
            const resultsDropdown = document.getElementById(
              "equipment-type-results-dropdown",
            );
            resultsDropdown.innerHTML = `<div class="result-item">Could not get session data. Is the tab on the correct McLeod page?</div>`;
            resultsDropdown.style.display = "block";
            return;
          }

          const { authToken, instanceIdentifier } = response;

          try {
            const fetchResponse = await fetch(
              "https://tms-reif.mcleodhosted.com:5695/mcleod-api-lme/lme/dispatch/match-trailer-type",
              {
                method: "PATCH",
                headers: {
                  accept: "application/json",
                  authorization: `Bearer ${authToken}`,
                  "content-type": "application/json",
                  "x-client-id": instanceIdentifier,
                },
                body: JSON.stringify({
                  lm_search: searchTerm,
                  _field_list: {
                    layoutName: "lme/dispatch/EquipmentTypeAppliesToTrailer",
                  },
                }),
                credentials: "include",
              },
            );

            if (!fetchResponse.ok) {
              throw new Error(`API error! status: ${fetchResponse.status}`);
            }

            const data = await fetchResponse.json();
            renderEquipmentTypeResults(data.data);
          } catch (error) {
            console.error("Error searching equipment types:", error);
            const resultsDropdown = document.getElementById(
              "equipment-type-results-dropdown",
            );
            resultsDropdown.innerHTML =
              '<div class="result-item">Error fetching results.</div>';
            resultsDropdown.style.display = "block";
          }
        },
      );
    },
  );
}

function renderCustomerResults(customers) {
  const resultsDropdown = document.getElementById("customer-results-dropdown");
  resultsDropdown.innerHTML = "";

  if (!customers || customers.length === 0) {
    resultsDropdown.innerHTML =
      '<div class="result-item">No customers found.</div>';
    resultsDropdown.style.display = "block";
    return;
  }

  customers.forEach((customer) => {
    const item = document.createElement("div");
    item.classList.add("result-item");
    item.innerHTML = `
            <div class="customer-name">${customer.name}</div>
            <div class="customer-details">${customer.address1 || ""}, ${customer.city || ""}</div>
        `;
    item.addEventListener("click", () => {
      selectedCustomer = customer;
      document.getElementById("customer-search").value = customer.name;
      resultsDropdown.innerHTML = "";
      resultsDropdown.style.display = "none";
      console.log("Selected customer:", selectedCustomer);

      document.querySelectorAll(".fill-data-btn").forEach((btn) => {
        btn.disabled = false;
      });
    });
    resultsDropdown.appendChild(item);
  });

  resultsDropdown.style.display = "block";
}

function renderCommodityResults(commodities) {
  const resultsDropdown = document.getElementById("commodity-results-dropdown");
  resultsDropdown.innerHTML = "";

  if (!commodities || commodities.length === 0) {
    resultsDropdown.innerHTML =
      '<div class="result-item">No commodities found.</div>';
    resultsDropdown.style.display = "block";
    return;
  }

  commodities.forEach((commodity) => {
    const item = document.createElement("div");
    item.classList.add("result-item");
    item.innerHTML = `
            <div class="commodity-descr">${commodity.descr}</div>
        `;
    item.addEventListener("click", () => {
      selectedCommodity = commodity;
      document.getElementById("commodity-search").value = commodity.descr;
      resultsDropdown.innerHTML = "";
      resultsDropdown.style.display = "none";
      console.log("Selected commodity:", selectedCommodity);
    });
    resultsDropdown.appendChild(item);
  });

  resultsDropdown.style.display = "block";
}

function renderEquipmentTypeResults(equipmentTypes) {
  const resultsDropdown = document.getElementById("equipment-type-results-dropdown");
  resultsDropdown.innerHTML = "";

  if (!equipmentTypes || equipmentTypes.length === 0) {
    resultsDropdown.innerHTML =
      '<div class="result-item">No equipment types found.</div>';
    resultsDropdown.style.display = "block";
    return;
  }

  equipmentTypes.forEach((equipmentType) => {
    const item = document.createElement("div");
    item.classList.add("result-item");
    item.innerHTML = `
            <div class="equipment-type-descr">${equipmentType.descr}</div>
        `;
    item.addEventListener("click", () => {
      selectedEquipmentType = equipmentType;
      document.getElementById("equipment-type-search").value = equipmentType.descr;
      resultsDropdown.innerHTML = "";
      resultsDropdown.style.display = "none";
      console.log("Selected equipment type:", selectedEquipmentType);
    });
    resultsDropdown.appendChild(item);
  });

  resultsDropdown.style.display = "block";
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

  let processUrl = "http://127.0.0.1:8000/process";
  const numPages = parseInt(numPagesInput.value, 10);
  if (!isNaN(numPages) && numPages > 0) {
    processUrl += `?num_pages=${numPages}`;
  }

  try {
    const response = await fetch(processUrl, {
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
  console.log(
    "triggerFieldFilling called for",
    loadStops.length,
    "delivery stops.",
  );
  const expectedTargetUrl =
    "https://tms-reif.mcleodhosted.com:5695/lme/dispatch/Orders?mode=add";

  if (
    !targetTabId ||
    !targetTabUrl ||
    !targetTabUrl.startsWith(expectedTargetUrl)
  ) {
    statusMessage.textContent = `Please navigate to the correct 'Add Order' page to fill data.`;
    return;
  }

  if (!selectedCustomer) {
    statusMessage.textContent =
      "Error: Please select a customer before filling data.";
    return;
  }

  const pickupAddress = loadStops[0]?.pickup_address;
  if (!pickupAddress) {
    statusMessage.textContent =
      "Error: Pickup address not found in the order data.";
    return;
  }

  const sendMessage = (payload) =>
    new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(targetTabId, payload, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response && response.status === "success") {
          resolve(response);
        } else {
          reject(
            new Error(
              response?.error ||
                `Unknown error from content script for action: ${payload.action}`,
            ),
          );
        }
      });
    });

  try {
    await new Promise((resolve, reject) => {
      chrome.scripting.executeScript(
        { target: { tabId: targetTabId }, files: ["content.js"] },
        () => {
          chrome.runtime.lastError
            ? reject(new Error(chrome.runtime.lastError.message))
            : resolve();
        },
      );
    });

    statusMessage.textContent = "Filling customer field...";
    await sendMessage({
      action: "fill_customer_field",
      customerName: selectedCustomer.name,
    });

    const formatDate = (dateStr) => {
      if (!dateStr) return "";
      const [year, month, day] = dateStr.split("-");
      return `${month}/${day}/${year}`;
    };

    let currentLoadNumber = loadStops[0]?.load;
    const pickupStopDiv = document.querySelector(
      `.order-group[data-load-number="${currentLoadNumber}"] .order-pickup-schedule-item`,
    );

    let pickupArriveEarlyFormatted = "";
    let pickupArriveLateFormatted = "";

    if (pickupStopDiv) {
      const pickupEarlyDate =
        pickupStopDiv.querySelector(".pickup-early-date")?.value;
      const pickupEarlyTime =
        pickupStopDiv.querySelector(".pickup-early-time")?.value;
      const pickupLateDate =
        pickupStopDiv.querySelector(".pickup-late-date")?.value;
      const pickupLateTime =
        pickupStopDiv.querySelector(".pickup-late-time")?.value;

      pickupArriveEarlyFormatted =
        pickupEarlyDate && pickupEarlyTime
          ? `${formatDate(pickupEarlyDate)} ${pickupEarlyTime.replace(":", "")}`
          : "";
      pickupArriveLateFormatted =
        pickupLateDate && pickupLateTime
          ? `${formatDate(pickupLateDate)} ${pickupLateTime.replace(":", "")}`
          : "";
    }

    statusMessage.textContent = "Filling pickup information...";
    await sendMessage({
      action: "fill_pickup_fields",
      pickupAddress: pickupAddress,
      arriveEarly: pickupArriveEarlyFormatted,
      arriveLate: pickupArriveLateFormatted,
    });

    statusMessage.textContent = "Fetching delivery locations...";
    const sessionData = await new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(
        targetTabId,
        { action: "get_session_data" },
        (response) => {
          if (chrome.runtime.lastError)
            reject(new Error(chrome.runtime.lastError.message));
          else if (response && response.authToken) resolve(response);
          else reject(new Error("Could not retrieve session data."));
        },
      );
    });
    const { authToken, instanceIdentifier } = sessionData;

    const fetchPromises = loadStops.map(async (stop) => {
      const textSearch = `pr ${stop.store_number}`;
      const res = await fetch(
        "https://tms-reif.mcleodhosted.com:5695/mcleod-api-lme/dispatch/location-suggestion",
        {
          method: "PATCH",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${authToken}`,
            "content-type": "application/json",
            "x-client-id": instanceIdentifier,
          },
          body: JSON.stringify({
            text_search: textSearch,
            filter_owner: false,
            lme_search: true,
            _field_list: { layoutName: "lme/dispatch/LocationLucene" },
          }),
          credentials: "include",
        },
      );
      if (!res.ok)
        throw new Error(`HTTP error fetching location! status: ${res.status}`);
      const data = await res.json();
      const matchedLocation = data.data.find(
        (e) => e.id.toLowerCase() === textSearch.toLowerCase(),
      );
      if (!matchedLocation)
        throw new Error(`No matching location for search: ${textSearch}`);
      const fullAddress = `${matchedLocation.name}, ${matchedLocation.address1}, ${matchedLocation.city_name}, ${matchedLocation.state} ${matchedLocation.zip_code}`;
      return { stop, fullAddress, matchedLocation };
    });

    const results = await Promise.all(fetchPromises);
    statusMessage.textContent =
      "All location data fetched. Automating fields...";

    const clicksNeeded = loadStops.length > 1 ? loadStops.length - 1 : 0;
    if (clicksNeeded > 0) {
      await sendMessage({
        action: "click_add_stop_button",
        clicks: clicksNeeded,
        expectedCount: loadStops.length,
      });
    }

    const fullAddresses = results.map((r) => r.fullAddress);
    await sendMessage({ action: "fill_location_fields", fullAddresses });

    statusMessage.textContent = "Filling schedule fields...";
    // Collect individually editable schedule values from each stop

    currentLoadNumber = loadStops[0]?.load;
    if (!currentLoadNumber) {
      console.error("No load number found for the current stops.");
      return;
    }

    const schedulesToFill = [];
    // Iterate over the loadStops passed to triggerFieldFilling
    // Each 'stop' here corresponds to a 'stop-item' in the DOM with a specific index within its load group.
    loadStops.forEach((stop, index) => {
      const stopItemDiv = document.querySelector(
        `.order-group[data-load-number="${currentLoadNumber}"] .stop-item[data-stop-index="${index}"]`,
      );

      if (!stopItemDiv) {
        console.warn(
          `stopItemDiv not found for load ${currentLoadNumber}, index ${index}`,
        );
        return; // Skip this stop if its DOM element isn't found
      }

      const earlyDate = stopItemDiv.querySelector(".stop-early-date")?.value;
      const earlyTime = stopItemDiv.querySelector(".stop-early-time")?.value;
      const lateDate = stopItemDiv.querySelector(".stop-late-date")?.value;
      const lateTime = stopItemDiv.querySelector(".stop-late-time")?.value;

      console.log(
        `Early Date for load ${currentLoadNumber}, index ${index}: `,
        earlyDate,
      );

      const formatDate = (dateStr) => {
        if (!dateStr) return "";
        const [year, month, day] = dateStr.split("-");
        return `${month}/${day}/${year}`;
      };

      const arriveEarlyFormatted =
        earlyDate && earlyTime
          ? `${formatDate(earlyDate)} ${earlyTime.replace(":", "")}`
          : "";
      const arriveLateFormatted =
        lateDate && lateTime
          ? `${formatDate(lateDate)} ${lateTime.replace(":", "")}`
          : "";

      schedulesToFill.push({
        arriveEarly: arriveEarlyFormatted,
        arriveLate: arriveLateFormatted,
      });
    });

    await sendMessage({
      action: "fill_schedule_fields",
      schedules: schedulesToFill, // Send the array of schedules
    });

    statusMessage.textContent = "Filling detail fields...";
    const detailFieldsData = results.map((r) => ({
      locationCode: r.matchedLocation.id,
      locationName: r.matchedLocation.name,
      address1: r.matchedLocation.address1,
      address2: r.matchedLocation.address2 || "",
      cityStateZip: `${r.matchedLocation.city_name}, ${r.matchedLocation.state} ${r.matchedLocation.zip_code}`,
    }));
    await sendMessage({ action: "fill_detail_fields", detailFieldsData });

    statusMessage.textContent = "Filling reference numbers...";
    // Prepare stops for fill_reference_fields, concatenating po_numbers if multiple
    const stopsForReferenceFilling = loadStops.map((stop) => {
      const poNumberToSend = Array.isArray(stop.po_numbers)
        ? stop.po_numbers.join("/")
        : stop.po_number; // Fallback if it's not an array for some reason
      return { ...stop, po_number: poNumberToSend };
    });
    await sendMessage({
      action: "fill_reference_fields",
      stops: stopsForReferenceFilling,
    });

    statusMessage.textContent = "Filling commodity field...";
    if (!selectedCommodity) {
      statusMessage.textContent =
        "Error: Please select a commodity before filling data.";
      return;
    }
    const commodityWeight = document.getElementById("commodity-weight").value;
    await sendMessage({
      action: "fill_commodity_field",
      commodityId: selectedCommodity.id,
      commodityWeight: commodityWeight,
    });

    statusMessage.textContent = "Filling equipment type...";
    if (!selectedEquipmentType) {
      statusMessage.textContent =
        "Error: Please select an equipment type before filling data.";
      return;
    }
    await sendMessage({
      action: "fill_equipment_type_field",
      equipmentTypeId: selectedEquipmentType.id,
    });

    statusMessage.textContent = "Filling freight charges...";
    await sendMessage({ action: "fill_freight_charge_fields" });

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
      if (!response.ok)
        throw new Error(`HTTP error! status: ${response.status}`);
      const data = await response.json();
      if (data.status === "completed") {
        clearInterval(interval);
        statusMessage.textContent = "Processing complete!";
        displayResults(data.data, jobId); // Pass jobId here
        fetchDocuments(); // Refresh the list of processed documents
      }
    } catch (error) {
      clearInterval(interval);
      console.error("Error polling for results:", error);
      statusMessage.textContent =
        "Error polling for results. See console for details.";
    }
  }, 5000);
}

function getTodayFormattedDate() {
  const today = new Date();
  const mm = String(today.getMonth() + 1).padStart(2, "0"); // January is 0!
  const dd = String(today.getDate()).padStart(2, "0");
  const yyyy = today.getFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function displayResults(data, currentJobId) {
  resultsContainer.innerHTML = "";
  selectedCustomer = null;

  const customerSearchContainer = document.createElement("div");
  customerSearchContainer.className = "customer-search-container";
  const customerSearchLabel = document.createElement("label");
  customerSearchLabel.setAttribute("for", "customer-search");
  customerSearchLabel.textContent = "Customer:";
  const customerSearchInput = document.createElement("input");
  customerSearchInput.type = "text";
  customerSearchInput.id = "customer-search";
  customerSearchInput.placeholder = "Search for a customer...";
  const customerResultsDropdown = document.createElement("div");
  customerResultsDropdown.id = "customer-results-dropdown";
  customerSearchContainer.appendChild(customerSearchLabel);
  customerSearchContainer.appendChild(customerSearchInput);
  customerSearchContainer.appendChild(customerResultsDropdown);
  resultsContainer.appendChild(customerSearchContainer);
  customerSearchInput.addEventListener("input", handleCustomerSearch);

  const commodityInputGroup = document.createElement("div"); // New wrapper
  commodityInputGroup.classList.add("commodity-input-group");

  const commoditySearchContainer = document.createElement("div");
  commoditySearchContainer.className = "commodity-search-container";
  const commoditySearchLabel = document.createElement("label");
  commoditySearchLabel.setAttribute("for", "commodity-search");
  commoditySearchLabel.textContent = "Commodity:";
  const commoditySearchInput = document.createElement("input");
  commoditySearchInput.type = "text";
  commoditySearchInput.id = "commodity-search";
  commoditySearchInput.placeholder = "Search for a commodity...";
  const commodityResultsDropdown = document.createElement("div");
  commodityResultsDropdown.id = "commodity-results-dropdown";
  commoditySearchContainer.appendChild(commoditySearchLabel);
  commoditySearchContainer.appendChild(commoditySearchInput);
  commoditySearchContainer.appendChild(commodityResultsDropdown);
  commodityInputGroup.appendChild(commoditySearchContainer); // Append to new wrapper
  commoditySearchInput.addEventListener("input", handleCommoditySearch);

  const commodityWeightContainer = document.createElement("div");
  commodityWeightContainer.className = "commodity-weight-container";
  const commodityWeightLabel = document.createElement("label");
  commodityWeightLabel.setAttribute("for", "commodity-weight");
  commodityWeightLabel.textContent = "Weight:";
  const commodityWeightInput = document.createElement("input");
  commodityWeightInput.type = "text";
  commodityWeightInput.id = "commodity-weight";
  commodityWeightInput.value = "25000"; // Default value
  commodityWeightInput.classList.add("editable-field");
  commodityWeightContainer.appendChild(commodityWeightLabel);
  commodityWeightContainer.appendChild(commodityWeightInput);
  commodityInputGroup.appendChild(commodityWeightContainer); // Append to new wrapper
  resultsContainer.appendChild(commodityInputGroup); // Append wrapper to resultsContainer

  const equipmentTypeSearchContainer = document.createElement("div");
  equipmentTypeSearchContainer.className = "equipment-type-search-container";
  const equipmentTypeSearchLabel = document.createElement("label");
  equipmentTypeSearchLabel.setAttribute("for", "equipment-type-search");
  equipmentTypeSearchLabel.textContent = "Equipment Type:";
  const equipmentTypeSearchInput = document.createElement("input");
  equipmentTypeSearchInput.type = "text";
  equipmentTypeSearchInput.id = "equipment-type-search";
  equipmentTypeSearchInput.placeholder = "Search for equipment type...";
  const equipmentTypeResultsDropdown = document.createElement("div");
  equipmentTypeResultsDropdown.id = "equipment-type-results-dropdown";
  equipmentTypeSearchContainer.appendChild(equipmentTypeSearchLabel);
  equipmentTypeSearchContainer.appendChild(equipmentTypeSearchInput);
  equipmentTypeSearchContainer.appendChild(equipmentTypeResultsDropdown);
  resultsContainer.appendChild(equipmentTypeSearchContainer);
  equipmentTypeSearchInput.addEventListener("input", handleEquipmentTypeSearch);

  // --- Start Stop Window UI ---
  const stopWindowSection = document.createElement("div");
  stopWindowSection.className = "stop-window-section";

  const stopWindowHeader = document.createElement("h4");
  stopWindowHeader.textContent = "Stop Window";
  stopWindowHeader.style.display = "flex";
  stopWindowHeader.style.justifyContent = "space-between";
  stopWindowHeader.style.alignItems = "center";

  const applyAllBtn = document.createElement("button");
  applyAllBtn.textContent = "Apply All";
  applyAllBtn.classList.add("apply-all-btn");
  applyAllBtn.addEventListener("click", () => {
    const globalEarlyDate = document.getElementById(
      "stopWindowEarlyDate",
    ).value;
    const globalEarlyTime = document.getElementById(
      "stopWindowEarlyTime",
    ).value;
    const globalLateDate = document.getElementById("stopWindowLateDate").value;
    const globalLateTime = document.getElementById("stopWindowLateTime").value;

    document.querySelectorAll(".stop-schedule-item").forEach((item) => {
      item.querySelector(".stop-early-date").value = globalEarlyDate;
      item.querySelector(".stop-early-time").value = globalEarlyTime;
      item.querySelector(".stop-late-date").value = globalLateDate;
      item.querySelector(".stop-late-time").value = globalLateTime;
    });
  });
  stopWindowHeader.appendChild(applyAllBtn);
  stopWindowSection.appendChild(stopWindowHeader);

  const stopWindowContainer = document.createElement("div");
  stopWindowContainer.className = "stop-window-container";

  const todayForDateInput = new Date().toISOString().split("T")[0]; // YYYY-MM-DD format
  const initialGlobalEarlyDate = todayForDateInput;
  const initialGlobalEarlyTime = "07:00";
  const initialGlobalLateDate = todayForDateInput;
  const initialGlobalLateTime = "14:00";

  const earlyDiv = document.createElement("div");
  earlyDiv.className = "stop-window-field";
  earlyDiv.innerHTML = `
      <label for="stopWindowEarlyDate">Arrive Early:</label>
      <input type="date" id="stopWindowEarlyDate" value="${initialGlobalEarlyDate}" class="editable-field">
      <input type="time" id="stopWindowEarlyTime" value="${initialGlobalEarlyTime}" class="editable-field">
  `;
  stopWindowContainer.appendChild(earlyDiv);

  const lateDiv = document.createElement("div");
  lateDiv.className = "stop-window-field";
  lateDiv.innerHTML = `
      <label for="stopWindowLateDate">Arrive Late:</label>
      <input type="date" id="stopWindowLateDate" value="${initialGlobalLateDate}" class="editable-field">
      <input type="time" id="stopWindowLateTime" value="${initialGlobalLateTime}" class="editable-field">
  `;
  stopWindowContainer.appendChild(lateDiv);

  stopWindowSection.appendChild(stopWindowContainer);
  resultsContainer.appendChild(stopWindowSection);
  // --- End Stop Window UI ---

  const { orders } = data;
  if (!orders || orders.length === 0) {
    resultsContainer.innerHTML += "<p>No orders found.</p>";
    return;
  }

  // Helper function to group stops by store_number and consolidate po_numbers
  function groupStopsByStoreNumber(stops) {
    const grouped = {};
    stops.forEach((stop) => {
      const key = stop.store_number; // Use store_number as the key
      if (!grouped[key]) {
        grouped[key] = {
          ...stop,
          po_numbers: [], // Initialize po_numbers as an array
          is_consolidated: false, // Flag to indicate if this stop is a consolidation
        };
        // Remove individual po_number if it exists, as we will use po_numbers array
        delete grouped[key].po_number;
      }
      grouped[key].po_numbers.push(stop.po_number);
      if (grouped[key].po_numbers.length > 1) {
        grouped[key].is_consolidated = true;
      }
    });
    return Object.values(grouped);
  }

  const ordersByLoad = orders.reduce((acc, order) => {
    (acc[order.load] = acc[order.load] || []).push(order);
    return acc;
  }, {});

  for (const loadNumber in ordersByLoad) {
    const rawLoadStops = ordersByLoad[loadNumber];
    const consolidatedLoadStops = groupStopsByStoreNumber(rawLoadStops);

    const detailsElement = document.createElement("details");
    detailsElement.classList.add("order-group");
    detailsElement.dataset.loadNumber = loadNumber;
    const summaryElement = document.createElement("summary");
    const summaryContent = document.createElement("div");
    summaryContent.style.display = "flex";
    summaryContent.style.justifyContent = "space-between";
    summaryContent.style.alignItems = "center";
    summaryContent.style.width = "100%";
    const summaryText = document.createElement("span");
    summaryText.textContent = `Order: ${loadNumber} (${consolidatedLoadStops.length} stops)`; // Use consolidated count
    summaryContent.appendChild(summaryText);

    const fillDataBtn = document.createElement("button");
    fillDataBtn.textContent = "Fill Data";
    fillDataBtn.classList.add("fill-data-btn");
    fillDataBtn.disabled = true;
    fillDataBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerFieldFilling(consolidatedLoadStops); // Pass consolidated stops
    });
    summaryContent.appendChild(fillDataBtn);
    summaryElement.appendChild(summaryContent);
    detailsElement.appendChild(summaryElement);

    // Add order-level pickup schedule fields
    const orderPickupScheduleDiv = document.createElement("div");
    orderPickupScheduleDiv.classList.add("order-pickup-schedule-item"); // New class for order-level pickup
    orderPickupScheduleDiv.innerHTML = `
        <h4>Pickup Schedule</h4>
        <div class="stop-window-field">
            <label>Arrive Early:</label>
            <input type="date" class="editable-field pickup-early-date order-${loadNumber}-pickup" value="${initialGlobalEarlyDate}">
            <input type="time" class="editable-field pickup-early-time order-${loadNumber}-pickup" value="${initialGlobalEarlyTime}">
        </div>
        <div class="stop-window-field">
            <label>Arrive Late:</label>
            <input type="date" class="editable-field pickup-late-date order-${loadNumber}-pickup" value="${initialGlobalLateDate}">
            <input type="time" class="editable-field pickup-late-time order-${loadNumber}-pickup" value="${initialGlobalLateTime}">
        </div>
    `;
    detailsElement.appendChild(orderPickupScheduleDiv);

    const orderDetailsDiv = document.createElement("div");
    orderDetailsDiv.classList.add("order-details");
    consolidatedLoadStops.forEach((stop, index) => {
      // Iterate consolidated stops
      const stopDiv = document.createElement("div");
      stopDiv.classList.add("stop-item");
      stopDiv.dataset.stopIndex = index;

      // Iterate over stop properties for display, handling po_numbers specially
      for (const key in stop) {
        // Skip is_consolidated flag from display
        if (key === "is_consolidated") continue;

        const label = document.createElement("label");
        label.textContent = `${key.replace(/_/g, " ")}:`;

        // Special handling for po_numbers
        if (key === "po_numbers") {
          const poListContainer = document.createElement("div");
          if (stop.po_numbers.length > 1) {
            const ul = document.createElement("ul");
            stop.po_numbers.forEach((po) => {
              const li = document.createElement("li");
              li.textContent = po;
              ul.appendChild(li);
            });
            poListContainer.appendChild(ul);
          } else {
            // If only one PO, display it as a single input for editing
            const input = document.createElement("input");
            input.type = "text";
            input.value = stop.po_numbers[0];
            input.classList.add("editable-field");
            input.dataset.key = key; // Store original key for handleSaveData
            poListContainer.appendChild(input);
          }
          stopDiv.appendChild(label);
          stopDiv.appendChild(poListContainer);
        } else {
          // All other fields as editable text inputs
          const input = document.createElement("input");
          input.type = "text";
          input.value = stop[key];
          input.classList.add("editable-field");
          input.dataset.key = key; // Store original key for handleSaveData
          stopDiv.appendChild(label);
          stopDiv.appendChild(input);
        }
      }
      orderDetailsDiv.appendChild(stopDiv);

      // --- Individual Stop Schedule UI ---
      const stopScheduleDetails = document.createElement("details");
      stopScheduleDetails.classList.add("stop-schedule-details");
      const stopScheduleSummary = document.createElement("summary");
      stopScheduleSummary.textContent = "Schedule Window";
      stopScheduleDetails.appendChild(stopScheduleSummary);

      const stopScheduleContainer = document.createElement("div");
      stopScheduleContainer.classList.add("stop-window-container");

      const stopEarlyDiv = document.createElement("div");
      stopEarlyDiv.className = "stop-window-field";
      stopEarlyDiv.innerHTML = `
          <label>Arrive Early:</label>
          <input type="date" class="editable-field stop-early-date order-${loadNumber}-${index}" value="${initialGlobalEarlyDate}">
          <input type="time" class="editable-field stop-early-time order-${loadNumber}-${index}" value="${initialGlobalEarlyTime}">
      `;
      stopScheduleContainer.appendChild(stopEarlyDiv);

      const stopLateDiv = document.createElement("div");
      stopLateDiv.className = "stop-window-field";
      stopLateDiv.innerHTML = `
          <label>Arrive Late:</label>
          <input type="date" class="editable-field stop-late-date order-${loadNumber}-${index}" value="${initialGlobalLateDate}">
          <input type="time" class="editable-field stop-late-time order-${loadNumber}-${index}" value="${initialGlobalLateTime}">
      `;
      stopScheduleContainer.appendChild(stopLateDiv);

      stopScheduleDetails.appendChild(stopScheduleContainer);
      stopDiv.appendChild(stopScheduleDetails);
    });
    detailsElement.appendChild(orderDetailsDiv);
    resultsContainer.appendChild(detailsElement);
  }
}
