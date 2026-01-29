// content.js

/**
 * Sets the value of a React-controlled input element and dispatches the necessary events.
 * This method is more reliable for frameworks like React that might otherwise ignore direct .value assignments.
 * @param {HTMLElement} input The input-like element.
 * @param {string} value The value to set.
 */
function setReactInputValue(input, value) {
  // Check if input is a valid element that can have a value
  if (!input || typeof input.value === "undefined") {
    console.warn(
      "setReactInputValue: provided element is not a valid input-like element.",
      input,
    );
    return;
  }

  // Get the descriptor from the element's specific prototype
  const prototype = Object.getPrototypeOf(input);
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

  if (descriptor && descriptor.set) {
    descriptor.set.call(input, value);
  } else {
    // Fallback for elements without a value setter on their prototype
    input.value = value;
  }

  const inputEvent = new Event("input", { bubbles: true });
  input.dispatchEvent(inputEvent);

  const changeEvent = new Event("change", { bubbles: true });
  input.dispatchEvent(changeEvent);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "fill_fields") {
    console.log("Content script: Received 'fill_fields' message.");
    console.log(
      "Content script: Field descriptions:",
      message.fieldDescriptions,
    );
    const fieldDescriptions = message.fieldDescriptions;
    fillInputFields(fieldDescriptions);
    sendResponse({
      status: "fields_filled",
      message: "Fields filling attempted.",
    });
  } else if (message.action === "get_session_data") {
    console.log("Content script: Received 'get_session_data' message.");
    const authToken = sessionStorage.getItem("auth-token");
    const instanceIdentifier = sessionStorage.getItem("instanceIdentifier");
    sendResponse({
      authToken: authToken,
      instanceIdentifier: instanceIdentifier,
    });
  } else if (message.action === "click_add_stop_button") {
    console.log(
      `Content script: Received 'click_add_stop_button' message. Clicks: ${message.clicks}`,
    );
    const button = document.getElementById("buttonAddAnotherStop");
    if (button) {
      (async () => {
        for (let i = 0; i < message.clicks; i++) {
          button.click();
          console.log(
            `Content script: Clicked "Add Another Stop" button ${
              i + 1
            } time(s).`,
          );
          // Wait a bit for the UI to react to the click before the next one
          await new Promise((resolve) => setTimeout(resolve, 250));
        }

        // Now, poll for the DOM to update with the new fields
        const expectedCount = message.expectedCount;
        const maxAttempts = 40; // Poll for 10 seconds
        let attempts = 0;

        const pollForElements = setInterval(() => {
          const elements = document.querySelectorAll(
            '[id="textboxLocationId"]',
          );
          if (elements.length >= expectedCount) {
            clearInterval(pollForElements);
            console.log(
              `Content script: Found ${elements.length} location fields. Expected at least ${expectedCount}. Proceeding.`,
            );
            sendResponse({ status: "success", clickedCount: message.clicks });
          } else {
            attempts++;
            if (attempts >= maxAttempts) {
              clearInterval(pollForElements);
              console.error(
                `Content script: Timed out waiting for location fields. Found ${elements.length}, expected ${expectedCount}.`,
              );
              sendResponse({
                status: "failure",
                error: `Timed out waiting for fields. Found ${elements.length}, expected ${expectedCount}.`,
              });
            }
          }
        }, 250);
      })();

      return true; // Indicates an asynchronous response.
    } else {
      console.error("Content script: 'buttonAddAnotherStop' not found.");
      sendResponse({ status: "failure", error: "Button not found" });
    }
  } else if (message.action === "fill_location_fields") {
    console.log(
      `Content script: Received 'fill_location_fields' message. Filling ${message.fullAddresses.length} fields.`,
    );
    let success = true;
    const locationInputFields = document.querySelectorAll(
      '[id="textboxLocationId"]',
    );

    if (locationInputFields.length === 0) {
      console.error(
        "Content script: No elements with id 'textboxLocationId' found.",
      );
      sendResponse({
        status: "failure",
        error: "No location input fields found.",
      });
      return;
    }

    message.fullAddresses.forEach((address, index) => {
      const parentElement = locationInputFields[index + 1]; // This is the div with the ID
      if (parentElement) {
        const inputField = parentElement.querySelector('input.txt-inputBase'); // Target the actual input
        if (inputField) {
          setReactInputValue(inputField, address);
          console.log(
            `Content script: Filled location input field ${
              index + 1
            } with ${address}`,
          );
        } else {
          console.warn(
            `Content script: Input field not found within parent for address at index ${
              index + 1
            }. Parent:`, parentElement
          );
          success = false;
        }
      } else {
        console.warn(
          `Content script: Parent element not found for address at index ${
            index + 1
          }.`,
        );
        success = false;
      }
    });
    sendResponse({ status: success ? "success" : "failure" });
  } else if (message.action === "fill_schedule_fields") {
    console.log(`Content script: Received 'fill_schedule_fields' message.`);
    let success = true;
    const { arriveEarly, arriveLate, stopCount } = message; // Get stopCount

    const earlyInputFields = document.querySelectorAll(
      '[id="textboxSchedArriveEarly"]',
    );
    if (earlyInputFields.length < stopCount + 1) {
      // Check if enough fields exist with offset
      console.warn(
        "Content script: Not enough elements with id 'textboxSchedArriveEarly' found for all stops.",
      );
      success = false;
    } else {
      // Start from index 1 in DOM elements, corresponding to index 0 in data
      for (let i = 0; i < stopCount; i++) {
        const parentElement = earlyInputFields[i + 1];
        if (parentElement) {
          const inputField = parentElement.querySelector('input.txt-inputBase'); // Target the actual input
          if (inputField) {
            setReactInputValue(inputField, arriveEarly);
            console.log(
              `Content script: Filled textboxSchedArriveEarly field ${
                i + 1
              } with ${arriveEarly}`,
            );
          } else {
            console.warn(
              `Content script: Input field not found within parent for textboxSchedArriveEarly field ${
                i + 1
              }. Parent:`, parentElement
            );
            success = false;
          }
        } else {
          console.warn(
            `Content script: Parent element not found for textboxSchedArriveEarly field ${
              i + 1
            }.`,
          );
          success = false;
        }
      }
    }

    const lateInputFields = document.querySelectorAll(
      '[id="textboxSchedArriveLate"]',
    );
    if (lateInputFields.length < stopCount + 1) {
      // Check if enough fields exist with offset
      console.warn(
        "Content script: Not enough elements with id 'textboxSchedArriveLate' found for all stops.",
      );
      success = false;
    } else {
      // Start from index 1 in DOM elements, corresponding to index 0 in data
      for (let i = 0; i < stopCount; i++) {
        const parentElement = lateInputFields[i + 1];
        if (parentElement) {
          const inputField = parentElement.querySelector('input.txt-inputBase'); // Target the actual input
          if (inputField) {
            setReactInputValue(inputField, arriveLate);
            console.log(
              `Content script: Filled textboxSchedArriveLate field ${
                i + 1
              } with ${arriveLate}`,
            );
          } else {
            console.warn(
              `Content script: Input field not found within parent for textboxSchedArriveLate field ${
                i + 1
              }. Parent:`, parentElement
            );
            success = false;
          }
        } else {
          console.warn(
            `Content script: Parent element not found for textboxSchedArriveLate field ${
              i + 1
            }.`,
          );
          success = false;
        }
      }
    }
    sendResponse({ status: success ? "success" : "failure" });
  } else if (message.action === "fill_detail_fields") {
    console.log(
      `Content script: Received 'fill_detail_fields' message. Filling ${message.detailFieldsData.length} stops.`,
    );
    let success = true;
    const { detailFieldsData } = message;

    const locationCodeInputs = document.querySelectorAll(
      '[id="textboxLocationCode"]',
    );
    const locationNameInputs = document.querySelectorAll(
      '[id="textboxLocationName"]',
    );
    const address1Inputs = document.querySelectorAll('[id="textboxAddress"]');
    const address2Inputs = document.querySelectorAll('[id="textboxAddress2"]');
    const cityStateInputs = document.querySelectorAll('[id="citystate"]');

    detailFieldsData.forEach((data, index) => {
      // Location Code
      const locCodeParent = locationCodeInputs[index + 1]; // +1 to skip the first field
      if (locCodeParent) {
        const locCodeInput = locCodeParent.querySelector('input.txt-inputBase');
        if (locCodeInput) {
          setReactInputValue(locCodeInput, data.locationCode);
          console.log(
            `Content script: Filled textboxLocationCode ${index + 1} with ${
              data.locationCode
            }`,
          );
        } else {
          console.warn(
            `Content script: Input field not found within parent for textboxLocationCode ${index + 1}. Parent:`, locCodeParent
          );
          success = false;
        }
      } else {
        console.warn(
          `Content script: Parent element not found for textboxLocationCode ${index + 1}.`,
        );
        success = false;
      }

      // Location Name
      const locNameParent = locationNameInputs[index + 1]; // +1 to skip the first field
      if (locNameParent) {
        const locNameInput = locNameParent.querySelector('input.txt-inputBase');
        if (locNameInput) {
          setReactInputValue(locNameInput, data.locationName);
          console.log(
            `Content script: Filled textboxLocationName ${index + 1} with ${
              data.locationName
            }`,
          );
        } else {
          console.warn(
            `Content script: Input field not found within parent for textboxLocationName ${index + 1}. Parent:`, locNameParent
          );
          success = false;
        }
      } else {
        console.warn(
          `Content script: Parent element not found for textboxLocationName ${index + 1}.`,
        );
        success = false;
      }

      // Address1
      const addr1Parent = address1Inputs[index + 1]; // +1 to skip the first field
      if (addr1Parent) {
        const addr1Input = addr1Parent.querySelector('input.txt-inputBase');
        if (addr1Input) {
          setReactInputValue(addr1Input, data.address1);
          console.log(
            `Content script: Filled textboxAddress ${index + 1} with ${
              data.address1
            }`,
          );
        } else {
          console.warn(
            `Content script: Input field not found within parent for textboxAddress ${index + 1}. Parent:`, addr1Parent
          );
          success = false;
        }
      } else {
        console.warn(`Content script: Parent element not found for textboxAddress ${index + 1}.`);
        success = false;
      }

      // Address2 (conditional)
      const addr2Parent = address2Inputs[index + 1]; // +1 to skip the first field
      if (addr2Parent && data.address2) {
        const addr2Input = addr2Parent.querySelector('input.txt-inputBase');
        if (addr2Input) {
          setReactInputValue(addr2Input, data.address2);
          console.log(
            `Content script: Filled textboxAddress2 ${index + 1} with ${
              data.address2
            }`,
          );
        } else {
          console.warn(
            `Content script: Input field not found within parent for textboxAddress2 ${index + 1}. Parent:`, addr2Parent
          );
        }
      } else if (!addr2Parent) {
        console.warn(
          `Content script: Parent element not found for textboxAddress2 ${
            index + 1
          } (skipped if data.address2 is empty).`,
        );
      }

      // City/State/Zip
      const cityStateParent = cityStateInputs[index + 1]; // +1 to skip the first field
      if (cityStateParent) {
        const cityStateInput = cityStateParent.querySelector('input.txt-inputBase');
        if (cityStateInput) {
          setReactInputValue(cityStateInput, data.cityStateZip);
          console.log(
            `Content script: Filled citystate ${index + 1} with ${
              data.cityStateZip
            }`,
          );
        } else {
          console.warn(
            `Content script: Input field not found within parent for citystate ${index + 1}. Parent:`, cityStateParent
          );
          success = false;
        }
      } else {
        console.warn(`Content script: Parent element not found for citystate ${index + 1}.`);
        success = false;
      }
    });
    sendResponse({ status: success ? "success" : "failure" });
  }
});

function fillInputFields(fieldDescriptions) {
  console.log("Content script: Starting to fill input fields...");
  fieldDescriptions.forEach((field) => {
    console.log(`Content script: Processing field: ${field.field}`);
    const parentElement = document.getElementById(field.parent_id);
    if (parentElement) {
      console.log(`Content script: Parent element '${field.parent_id}' found.`);
      const inputField =
        parentElement.querySelector(`.${field.input_class}`) ||
        parentElement.querySelector("input");

      if (inputField) {
        console.log(`Content script: Input field found for '${field.field}'.`);
        let randomData = "";
        if (field.field === "customer") {
          randomData = "Test Customer " + Math.floor(Math.random() * 1000);
        } else if (field.field === "mode") {
          const modes = ["pickup", "delivery", "return"];
          randomData = modes[Math.floor(Math.random() * modes.length)];
        } else {
          randomData = "Random Data " + Math.floor(Math.random() * 1000);
        }
        setReactInputValue(inputField, randomData);
        console.log(
          `Content script: Filled '${field.field}' with data: '${randomData}'`,
        );

        console.log(
          `Content script: Dispatched 'input' and 'change' events for '${field.field}'.`,
        );
      } else {
        console.warn(
          `Content script: Input field with class '${field.input_class}' or generic 'input' not found within parent '${field.parent_id}' for field '${field.field}'.`,
        );
      }
    } else {
      console.warn(
        `Content script: Parent element with ID '${field.parent_id}' not found for field '${field.field}'.`,
      );
    }
  });
  console.log("Content script: Finished attempting to fill input fields.");
}
