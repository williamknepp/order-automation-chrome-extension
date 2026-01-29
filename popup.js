console.log("popup.js loaded");

const pdfUpload = document.getElementById("pdf-upload");
const processBtn = document.getElementById("process-btn");
const fillFieldsBtn = document.getElementById("fill-fields-btn");
const statusMessage = document.getElementById("status-message");
const resultsContainer = document.getElementById("results-container");
const uploadLabel = document.querySelector(".upload-label");

let file;
let targetTabId = null;
let targetTabUrl = null;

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

// Field descriptions for auto-filling (reusable)
const FIELD_DESCRIPTIONS = [
  {
    field: "customer",
    required: true,
    parent_id: "textboxCustomerId",
    textfield_div_class: "txt-textboxBase",
    input_class: "txt-inputBase",
  },
  {
    field: "mode",
    required: true,
    parent_id: "textboxOrderMode",
    textfield_div_class: "txt-textboxBase",
    input_class: "txt-inputBase",
  },
];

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

// Event listener for the new "Fill Fields" button (REMOVED)
// fillFieldsBtn.addEventListener('click', () => {
//     if (targetTabId && targetTabUrl) {
//         triggerFieldFilling(FIELD_DESCRIPTIONS);
//     } else {
//         statusMessage.textContent = "Error: Target tab info not available. Reload extension and try again.";
//         console.error("Target tab ID or URL is null. Cannot trigger field filling.");
//     }
// });

function triggerFieldFilling(loadStops) {
  console.log(
    "triggerFieldFilling function called with targetTabUrl:",
    targetTabUrl,
  );
  const expectedTargetUrl =
    "https://tms-reif.mcleodhosted.com:5695/lme/dispatch/Orders?mode=add";

  if (!targetTabId || !targetTabUrl) {
    statusMessage.textContent =
      "Error: Target tab info not available. Reload extension and try again.";
    console.error(
      "Target tab ID or URL is null. Cannot trigger field filling.",
    );
    return;
  }

  if (targetTabUrl && targetTabUrl.startsWith(expectedTargetUrl)) {
    console.log(
      "Target tab URL matches. Attempting to inject content script and retrieve session data.",
    );

    chrome.scripting.executeScript(
      {
        target: { tabId: targetTabId },
        files: ["content.js"],
      },
      () => {
        if (chrome.runtime.lastError) {
          console.error(
            "Failed to inject content script:",
            chrome.runtime.lastError.message,
          );
          statusMessage.textContent = `Error injecting content script: ${chrome.runtime.lastError.message}`;
          return;
        }

        // First, request session data from content script
        chrome.tabs.sendMessage(
          targetTabId,
          { action: "get_session_data" },
          async (response) => {
            if (chrome.runtime.lastError) {
              console.error(
                "Error sending message to get session data:",
                chrome.runtime.lastError.message,
              );
              statusMessage.textContent = `Error getting session data: ${chrome.runtime.lastError.message}`;
              return;
            }
            if (response) {
              const { authToken, instanceIdentifier } = response;
              console.log("Auth Token:", authToken);
              console.log("Instance Identifier:", instanceIdentifier);

              if (!authToken || !instanceIdentifier) {
                statusMessage.textContent =
                  "Error: Auth Token or Instance Identifier not found in session storage.";
                console.error("Auth Token or Instance Identifier not found.");
                return;
              }

              const fetchPromises = loadStops.map(async (stop) => {
                const storeNumberPart = stop.store_number;
                const textSearch = `pr ${storeNumberPart}`;
                statusMessage.textContent = `Fetching location for stop ${stop.load}-${stop.id}...`;

                try {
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
                        _field_list: {
                          layoutName: "lme/dispatch/LocationLucene",
                        },
                      }),
                      credentials: "include",
                    },
                  );

                  if (!res.ok) {
                    throw new Error(`HTTP error! status: ${res.status}`);
                  }

                  const raw = await res.text();
                  let data;
                  try {
                    data = JSON.parse(raw);
                  } catch (e) {
                    console.error("Failed to parse JSON response:", e);
                    data = raw;
                  }
                  console.log(
                    `Location suggestion for stop ${stop.load}-${stop.store_number}:`,
                    data,
                  );
                  statusMessage.textContent = `Location fetched for stop ${stop.load}-${stop.store_number}!`;

                  if (data && Array.isArray(data.data)) {
                    const matchedLocation = data.data.find(
                      (entry) =>
                        entry.id.toLowerCase() === textSearch.toLowerCase(),
                    );

                    if (matchedLocation) {
                      const fullAddress = `${matchedLocation.name}, ${matchedLocation.address1}, ${matchedLocation.city_name}, ${matchedLocation.state} ${matchedLocation.zip_code}`;
                      console.log(
                        `Full Address for stop ${stop.load}-${stop.store_number}:`,
                        fullAddress,
                      );
                      return { stop, fullAddress, matchedLocation, success: true };
                    } else {
                      console.warn(
                        `No matching location found in response for textSearch: ${textSearch}`,
                      );
                      return { stop, success: false, error: "No match" };
                    }
                  } else {
                    console.warn(
                      `API response for textSearch: ${textSearch} did not contain a data array.`,
                      data,
                    );
                    return { stop, success: false, error: "Invalid API response" };
                  }
                } catch (error) {
                  console.error(
                    `Error fetching location for stop ${stop.load}-${stop.id}:`,
                    error,
                  );
                  statusMessage.textContent = `Error fetching location for stop ${stop.load}-${stop.id}. See console for details.`;
                  return { stop, success: false, error: error.message };
                }
              });

              const results = await Promise.all(fetchPromises);
              const allSuccessful = results.every(result => result.success);

              if (allSuccessful) {
                statusMessage.textContent = "All location data fetches successful! Proceeding to automation.";
                const clicksNeeded = loadStops.length > 1 ? loadStops.length - 1 : 0;
                const fullAddresses = results.filter(r => r.success).map(r => r.fullAddress);
                const expectedLocationFields = fullAddresses.length + 1; // +1 for the master/skipped field

                const proceedToFillFields = () => {
                  console.log(`Sending message to content.js to fill location fields with:`, fullAddresses);
                  chrome.tabs.sendMessage(
                    targetTabId,
                    { action: "fill_location_fields", fullAddresses: fullAddresses },
                    (response) => {
                      if (chrome.runtime.lastError) {
                        console.error("Error sending message to fill_location_fields:", chrome.runtime.lastError.message);
                        statusMessage.textContent = `Error filling location fields: ${chrome.runtime.lastError.message}`;
                      } else if (response && response.status === "success") {
                        statusMessage.textContent = `Successfully filled all ${fullAddresses.length} location fields. Now filling schedule fields.`;
                        console.log("Location fields filling successful. Now filling schedule fields.");

                        // Prepare data for detail fields
                        const detailFieldsData = results.filter(r => r.success).map(r => {
                          const matchedLocation = r.matchedLocation; 
                          return {
                            locationCode: matchedLocation.id,
                            locationName: matchedLocation.name,
                            address1: matchedLocation.address1,
                            address2: matchedLocation.address2 || "", 
                            cityStateZip: `${matchedLocation.city_name}, ${matchedLocation.state} ${matchedLocation.zip_code}`
                          };
                        });

                        // Send message to fill schedule fields
                        chrome.tabs.sendMessage(
                          targetTabId,
                          { 
                            action: "fill_schedule_fields", 
                            arriveEarly: "01/23/2026 0700", 
                            arriveLate: "01/23/2026 1400",
                            stopCount: loadStops.length // Pass the total number of stops
                          },
                          (scheduleResponse) => {
                            if (chrome.runtime.lastError) {
                              console.error("Error sending message to fill_schedule_fields:", chrome.runtime.lastError.message);
                              statusMessage.textContent = `Error filling schedule fields: ${chrome.runtime.lastError.message}`;
                            } else if (scheduleResponse && scheduleResponse.status === "success") {
                              statusMessage.textContent = `Successfully filled all schedule fields. Now filling detail fields.`;
                              console.log("Schedule fields filling successful. Now filling detail fields.");

                              // Send message to fill detail fields
                              chrome.tabs.sendMessage(
                                targetTabId,
                                { 
                                  action: "fill_detail_fields", 
                                  detailFieldsData: detailFieldsData 
                                },
                                (detailResponse) => {
                                  if (chrome.runtime.lastError) {
                                    console.error("Error sending message to fill_detail_fields:", chrome.runtime.lastError.message);
                                    statusMessage.textContent = `Error filling detail fields: ${chrome.runtime.lastError.message}`;
                                  } else if (detailResponse && detailResponse.status === "success") {
                                    statusMessage.textContent = `Successfully filled all detail fields. Automation complete!`;
                                    console.log("Detail fields filling successful. Automation complete!");
                                  } else {
                                    statusMessage.textContent = "Filling of detail fields failed. Automation halted.";
                                    console.error("Detail fields filling failed:", detailResponse);
                                  }
                                }
                              );

                            } else {
                              statusMessage.textContent = "Filling of schedule fields failed. Automation halted.";
                              console.error("Schedule fields filling failed:", scheduleResponse);
                            }
                          }
                        );

                      } else {
                        statusMessage.textContent = "Filling of location fields failed. Halting automation.";
                        console.error("Location fields filling failed:", response);
                      }
                    }
                  );
                };

                if (clicksNeeded > 0) {
                  console.log(`Sending message to content.js to click "Add Another Stop" button ${clicksNeeded} times.`);
                  chrome.tabs.sendMessage(
                    targetTabId,
                    { action: "click_add_stop_button", clicks: clicksNeeded, expectedCount: expectedLocationFields },
                    (response) => {
                      if (chrome.runtime.lastError) {
                        console.error("Error sending message to click_add_stop_button:", chrome.runtime.lastError.message);
                        statusMessage.textContent = `Error automating clicks: ${chrome.runtime.lastError.message}`;
                      } else if (response && response.status === "success") {
                        statusMessage.textContent = `Successfully clicked "Add Another Stop" button ${clicksNeeded} times. Proceeding to fill fields.`;
                        console.log("Button clicks automation successful. Proceeding to fill fields.");
                        proceedToFillFields(); // Call function to fill fields after clicks
                      } else {
                        statusMessage.textContent = "Automation of button clicks failed. Halting automation.";
                        console.error("Button clicks automation failed:", response);
                      }
                    }
                  );
                } else {
                  statusMessage.textContent = "No additional stops to add. Proceeding to fill fields.";
                  console.log("No additional stops to add. Proceeding to fill fields.");
                  proceedToFillFields(); // Call function to fill fields directly
                }
              } else {
                statusMessage.textContent = "Some location data fetches failed. Automation halted.";
                console.error("Some location data fetches failed. Check console for details.");
              }
            } else {
              console.error("No response received for session data request.");
              statusMessage.textContent = "Error: No session data received.";
            }
          },
        );
      },
    );
  } else {
    console.log(
      `Not on the exact target page (${expectedTargetUrl}), skipping field filling. Current targetTabUrl: ${targetTabUrl}`,
    );
    statusMessage.textContent = `Please navigate to ${expectedTargetUrl} to fill fields.`;
  }
}

function pollForResult(jobId) {
  const interval = setInterval(async () => {
    try {
      const response = await fetch(`http://127.0.0.1:8000/status/${jobId}`);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (data.status === "completed") {
        clearInterval(interval);
        statusMessage.textContent = "Processing complete!";
        displayResults(data.data);
      }
    } catch (error) {
      clearInterval(interval);
      console.error("Error polling for results:", error);
      statusMessage.textContent =
        "Error polling for results. See console for details.";
    }
  }, 5000);
}

function displayResults(data) {
  resultsContainer.innerHTML = ""; // Clear previous results

  const { orders } = data;
  if (!orders || orders.length === 0) {
    resultsContainer.innerHTML = "<p>No orders found.</p>";
    return;
  }

  // Group orders by 'load' (now referred to as 'Order' in UI)
  const ordersByLoad = orders.reduce((acc, order) => {
    (acc[order.load] = acc[order.load] || []).push(order);
    return acc;
  }, {});

  for (const loadNumber in ordersByLoad) {
    const loadStops = ordersByLoad[loadNumber];

    const detailsElement = document.createElement("details");
    detailsElement.classList.add("order-group"); // Add class for styling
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
    fillDataBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerFieldFilling(loadStops); // Pass the specific loadStops for this order
    });
    summaryContent.appendChild(fillDataBtn);

    summaryElement.appendChild(summaryContent);
    detailsElement.appendChild(summaryElement);

    const orderDetailsDiv = document.createElement("div");
    orderDetailsDiv.classList.add("order-details");

    loadStops.forEach((stop, index) => {
      const stopDiv = document.createElement("div");
      stopDiv.classList.add("stop-item");
      stopDiv.dataset.load = stop.load; // Store load number for identification
      stopDiv.dataset.index = index; // Store original index for identification

      for (const key in stop) {
        const label = document.createElement("label");
        label.textContent = `${key.replace(/_/g, " ")}:`; // Format key for display

        const input = document.createElement("input");
        input.type = "text";
        input.value = stop[key];
        input.dataset.key = key; // Store original key for identification
        input.classList.add("editable-field");
        input.id = `order-${loadNumber}-stop-${index}-${key}`; // Unique ID

        stopDiv.appendChild(label);
        stopDiv.appendChild(input);
      }

      // Add Pickup/Delivery toggle
      const toggleContainer = document.createElement("div");
      toggleContainer.classList.add("toggle-container");
      const toggleLabel = document.createElement("label");
      toggleLabel.textContent = "Type:";
      const toggleSwitch = document.createElement("input");
      toggleSwitch.type = "checkbox";
      toggleSwitch.classList.add("pickup-delivery-toggle");
      toggleSwitch.id = `order-${loadNumber}-stop-${index}-type-toggle`;

      const toggleSpan = document.createElement("span");
      toggleSpan.classList.add("slider", "round");

      const initialType = index === 0 ? "Pickup" : "Delivery";
      toggleSwitch.checked = initialType === "Pickup"; // Checked for Pickup, unchecked for Delivery

      const typeDisplay = document.createElement("span");
      typeDisplay.classList.add("type-display");
      typeDisplay.textContent = initialType;

      toggleSwitch.addEventListener("change", () => {
        typeDisplay.textContent = toggleSwitch.checked ? "Pickup" : "Delivery";
      });

      const switchLabel = document.createElement("label");
      switchLabel.classList.add("switch");
      switchLabel.appendChild(toggleSwitch);
      switchLabel.appendChild(toggleSpan);

      toggleContainer.appendChild(toggleLabel);
      toggleContainer.appendChild(typeDisplay); // Display current type next to toggle
      toggleContainer.appendChild(switchLabel);
      stopDiv.appendChild(toggleContainer);

      const actionsDiv = document.createElement("div");
      actionsDiv.classList.add("stop-actions");

      const saveBtn = document.createElement("button");
      saveBtn.textContent = "Save";
      saveBtn.classList.add("save-btn");
      saveBtn.addEventListener("click", (event) => {
        const editedStop = {};
        stopDiv.querySelectorAll(".editable-field").forEach((input) => {
          editedStop[input.dataset.key] = input.value;
        });
        editedStop.type = toggleSwitch.checked ? "Pickup" : "Delivery"; // Add type to saved stop
        console.log("Saved stop:", editedStop);
        statusMessage.textContent = `Stop ${stop.load}-${index + 1} (${editedStop.type}) saved!`;
      });

      const cancelBtn = document.createElement("button");
      cancelBtn.textContent = "Cancel";
      cancelBtn.classList.add("cancel-btn");
      cancelBtn.addEventListener("click", () => {
        for (const key in stop) {
          const input = stopDiv.querySelector(`input[data-key="${key}"]`);
          if (input) {
            input.value = stop[key];
          }
        }
        toggleSwitch.checked = initialType === "Pickup"; // Revert toggle state
        typeDisplay.textContent = initialType; // Revert display text
        statusMessage.textContent = `Changes for stop ${stop.load}-${index + 1} cancelled.`;
      });

      actionsDiv.appendChild(saveBtn);
      actionsDiv.appendChild(cancelBtn);
      stopDiv.appendChild(actionsDiv);
      orderDetailsDiv.appendChild(stopDiv);
    });

    detailsElement.appendChild(orderDetailsDiv);
    resultsContainer.appendChild(detailsElement);
  }

  // After processing is complete and displayed, attempt to fill fields
  if (targetTabId && targetTabUrl) {
    // triggerFieldFilling(FIELD_DESCRIPTIONS);    } else {
    console.error(
      "Target tab ID or URL is null after processing. Cannot trigger field filling.",
    );
    statusMessage.textContent =
      "Processing complete, but cannot fill fields: target tab info missing.";
  }
}
