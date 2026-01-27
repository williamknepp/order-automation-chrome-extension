// content.js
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
      let clickedCount = 0;
      for (let i = 0; i < message.clicks; i++) {
        button.click();
        clickedCount++;
        console.log(
          `Content script: Clicked "Add Another Stop" button ${clickedCount} time(s).`,
        );
      }
      sendResponse({ status: "success", clickedCount: clickedCount });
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
      const inputField = locationInputFields[index + 1]; // +1 to skip the first field
      if (inputField) {
        inputField.value = address;
        inputField.dispatchEvent(new Event("input", { bubbles: true }));
        inputField.dispatchEvent(new Event("change", { bubbles: true }));
        console.log(
          `Content script: Filled location input field ${index + 1} with ${address}`,
        );
      } else {
        console.warn(
          `Content script: Not enough location input fields found for address at index ${index + 1}.`,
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
        const inputField = earlyInputFields[i + 1];
        if (inputField) {
          inputField.value = arriveEarly;
          inputField.dispatchEvent(new Event("input", { bubbles: true }));
          inputField.dispatchEvent(new Event("change", { bubbles: true }));
          console.log(
            `Content script: Filled textboxSchedArriveEarly field ${i + 1} with ${arriveEarly}`,
          );
        } else {
          console.warn(
            `Content script: textboxSchedArriveEarly field ${i + 1} not found.`,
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
        const inputField = lateInputFields[i + 1];
        if (inputField) {
          inputField.value = arriveLate;
          inputField.dispatchEvent(new Event("input", { bubbles: true }));
          inputField.dispatchEvent(new Event("change", { bubbles: true }));
          console.log(
            `Content script: Filled textboxSchedArriveLate field ${i + 1} with ${arriveLate}`,
          );
        } else {
          console.warn(
            `Content script: textboxSchedArriveLate field ${i + 1} not found.`,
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
      const locCodeInput = locationCodeInputs[index + 1]; // +1 to skip the first field
      if (locCodeInput) {
        locCodeInput.value = data.locationCode;
        locCodeInput.dispatchEvent(new Event("input", { bubbles: true }));
        locCodeInput.dispatchEvent(new Event("change", { bubbles: true }));
        console.log(
          `Content script: Filled textboxLocationCode ${index + 1} with ${data.locationCode}`,
        );
      } else {
        console.warn(
          `Content script: textboxLocationCode ${index + 1} not found.`,
        );
        success = false;
      }

      // Location Name
      const locNameInput = locationNameInputs[index + 1]; // +1 to skip the first field
      if (locNameInput) {
        locNameInput.value = data.locationName;
        locNameInput.dispatchEvent(new Event("input", { bubbles: true }));
        locNameInput.dispatchEvent(new Event("change", { bubbles: true }));
        console.log(
          `Content script: Filled textboxLocationName ${index + 1} with ${data.locationName}`,
        );
      } else {
        console.warn(
          `Content script: textboxLocationName ${index + 1} not found.`,
        );
        success = false;
      }

      // Address1
      const addr1Input = address1Inputs[index + 1]; // +1 to skip the first field
      if (addr1Input) {
        addr1Input.value = data.address1;
        addr1Input.dispatchEvent(new Event("input", { bubbles: true }));
        addr1Input.dispatchEvent(new Event("change", { bubbles: true }));
        console.log(
          `Content script: Filled textboxAddress ${index + 1} with ${data.address1}`,
        );
      } else {
        console.warn(`Content script: textboxAddress ${index + 1} not found.`);
        success = false;
      }

      // Address2 (conditional)
      const addr2Input = address2Inputs[index + 1]; // +1 to skip the first field
      if (addr2Input && data.address2) {
        // Only fill if address2 exists in data and input field exists
        addr2Input.value = data.address2;
        addr2Input.dispatchEvent(new Event("input", { bubbles: true }));
        addr2Input.dispatchEvent(new Event("change", { bubbles: true }));
        console.log(
          `Content script: Filled textboxAddress2 ${index + 1} with ${data.address2}`,
        );
      } else if (!addr2Input) {
        console.warn(
          `Content script: textboxAddress2 ${index + 1} not found (skipped if data.address2 is empty).`,
        );
      }

      // City/State/Zip
      const cityStateInput = cityStateInputs[index + 1]; // +1 to skip the first field
      if (cityStateInput) {
        cityStateInput.value = data.cityStateZip;
        cityStateInput.dispatchEvent(new Event("input", { bubbles: true }));
        cityStateInput.dispatchEvent(new Event("change", { bubbles: true }));
        console.log(
          `Content script: Filled citystate ${index + 1} with ${data.cityStateZip}`,
        );
      } else {
        console.warn(`Content script: citystate ${index + 1} not found.`);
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
        inputField.value = randomData;
        console.log(
          `Content script: Filled '${field.field}' with data: '${randomData}'`,
        );

        inputField.dispatchEvent(new Event("input", { bubbles: true }));
        inputField.dispatchEvent(new Event("change", { bubbles: true }));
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
