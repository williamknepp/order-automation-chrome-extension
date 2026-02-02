if (typeof window.myContentScriptInjected === "undefined") {
  window.myContentScriptInjected = true;

  console.log("Content script injected and listener attached.");

  /**
   * Waits for an element to appear in the DOM and be visible.
   * @param {string} selector The CSS selector for the element.
   * @param {number} timeout The timeout in milliseconds.
   * @returns {Promise<Element|null>} A promise that resolves with the element or null if timed out.
   */
  function waitForElement(selector, timeout) {
    return new Promise((resolve) => {
      const interval = setInterval(() => {
        const element = document.querySelector(selector);
        if (element && window.getComputedStyle(element).display !== "none") {
          clearInterval(interval);
          resolve(element);
        }
      }, 250); // check every 250ms

      setTimeout(() => {
        clearInterval(interval);
        console.warn(
          `waitForElement: timed out waiting for selector "${selector}"`,
        );
        resolve(null);
      }, timeout);
    });
  }

  /**
   * Waits for an element to disappear from the DOM or become hidden.
   * @param {string} selector The CSS selector for the element.
   * @param {number} timeout The timeout in milliseconds.
   * @returns {Promise<boolean>} A promise that resolves with true if the element disappeared, or false if it timed out.
   */
  function waitForElementToDisappear(selector, timeout) {
    return new Promise((resolve) => {
      const interval = setInterval(() => {
        const element = document.querySelector(selector);
        if (!element || window.getComputedStyle(element).display === "none") {
          clearInterval(interval);
          resolve(true);
        }
      }, 250); // check every 250ms

      setTimeout(() => {
        clearInterval(interval);
        console.warn(
          `waitForElementToDisappear: timed out waiting for selector "${selector}" to disappear`,
        );
        resolve(false);
      }, timeout);
    });
  }

  /**
   * Sets the value of a React-controlled input element and dispatches the necessary events.
   * This method is more reliable for frameworks like React that might otherwise ignore direct .value assignments.
   * @param {HTMLElement} input The input-like element.
   * @param {string} value The value to set.
   */
  function setReactInputValue(input, value) {
    if (!input || typeof input.value === "undefined") {
      console.warn(
        "setReactInputValue: provided element is not a valid input-like element.",
        input,
      );
      return;
    }
    const prototype = Object.getPrototypeOf(input);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
    if (descriptor && descriptor.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }
    const inputEvent = new Event("input", { bubbles: true });
    input.dispatchEvent(inputEvent);
    const changeEvent = new Event("change", { bubbles: true });
    input.dispatchEvent(changeEvent);
  }

  function findReferenceParent(panelText) {
    const allElements = document.querySelectorAll("*");

    for (const element of allElements) {
      if (
        element.children.length === 0 &&
        element.textContent.trim() === "Reference Numbers"
      ) {
        const nextSibling = element.nextElementSibling;

        if (nextSibling) {
          if (nextSibling.textContent.trim() === "0") {
            return element.parentElement;
          }
        }
      }
    }

    return null;
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "get_session_data") {
      const authToken = sessionStorage.getItem("auth-token");
      const instanceIdentifier = sessionStorage.getItem("instanceIdentifier");
      sendResponse({
        authToken: authToken,
        instanceIdentifier: instanceIdentifier,
      });
    } else if (message.action === "fill_customer_field") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_customer_field Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const parentElement = document.getElementById("textboxCustomerId");
          if (!parentElement)
            return errorMsg("Customer field parent not found.");
          const inputField = parentElement.querySelector("input.txt-inputBase");
          if (!inputField) return errorMsg("Customer input field not found.");
          setReactInputValue(inputField, message.customerName);

          const firstItem = await waitForElement(
            ".ovr-overlay .row-base.row-hoverShade",
            10000,
          );
          if (!firstItem)
            return errorMsg(
              "Customer overlay or its content did not appear within the time limit.",
            );

          firstItem.click();
          document.body.dispatchEvent(
            new KeyboardEvent("keydown", {
              bubbles: true,
              cancelable: true,
              keyCode: 27,
              key: "Escape",
              code: "Escape",
            }),
          );

          if (!(await waitForElementToDisappear(".ovr-overlay", 5000))) {
            return errorMsg("Customer overlay did not disappear after click.");
          }
          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "fill_pickup_fields") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_pickup_fields Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const locParent = document.querySelectorAll(
            '[id="textboxLocationId"]',
          )[0];
          if (!locParent) return errorMsg("Pickup location parent not found.");
          const locInput = locParent.querySelector("input.txt-inputBase");
          if (!locInput) return errorMsg("Pickup location input not found.");

          setReactInputValue(locInput, message.pickupAddress);
          const firstItem = await waitForElement(
            ".ovr-overlay .row-base.row-hoverShade",
            10000,
          );
          if (!firstItem)
            return errorMsg(
              "Pickup location overlay or its content did not appear.",
            );
          firstItem.click();

          document.body.dispatchEvent(
            new KeyboardEvent("keydown", {
              bubbles: true,
              cancelable: true,
              keyCode: 27,
              key: "Escape",
              code: "Escape",
            }),
          );
          if (!(await waitForElementToDisappear(".ovr-overlay", 5000)))
            return errorMsg("Pickup overlay did not disappear.");

          const earlyParent = document.querySelectorAll(
            '[id="textboxSchedArriveEarly"]',
          )[0];
          if (!earlyParent)
            return errorMsg("Pickup 'Arrive Early' parent not found.");
          const earlyInput = earlyParent.querySelector("input.txt-inputBase");
          if (!earlyInput)
            return errorMsg("Pickup 'Arrive Early' input not found.");
          setReactInputValue(earlyInput, message.arriveEarly);

          const lateParent = document.querySelectorAll(
            '[id="textboxSchedArriveLate"]',
          )[0];
          if (!lateParent)
            return errorMsg("Pickup 'Arrive Late' parent not found.");
          const lateInput = lateParent.querySelector("input.txt-inputBase");
          if (!lateInput)
            return errorMsg("Pickup 'Arrive Late' input not found.");
          setReactInputValue(lateInput, message.arriveLate);

          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "click_add_stop_button") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`click_add_stop_button Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const button = document.getElementById("buttonAddAnotherStop");
          if (!button) return errorMsg("'buttonAddAnotherStop' not found.");

          for (let i = 0; i < message.clicks; i++) {
            button.click();
            await new Promise((resolve) => setTimeout(resolve, 250));
          }

          const { expectedCount } = message;
          let attempts = 0;
          const maxAttempts = 40; // 10 seconds
          const poll = setInterval(() => {
            const elements = document.querySelectorAll(
              '[id="textboxLocationId"]',
            );
            if (elements.length >= expectedCount) {
              clearInterval(poll);
              sendResponse({ status: "success" });
            } else {
              attempts++;
              if (attempts >= maxAttempts) {
                clearInterval(poll);
                errorMsg(
                  `Timed out waiting for fields. Found ${elements.length}, expected ${expectedCount}.`,
                );
              }
            }
          }, 250);
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "fill_location_fields") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_location_fields Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const fields = document.querySelectorAll('[id="textboxLocationId"]');
          if (fields.length < message.fullAddresses.length + 1)
            return errorMsg("Not enough location fields for all deliveries.");

          for (let i = 0; i < message.fullAddresses.length; i++) {
            const parent = fields[i + 1];
            const input = parent.querySelector("input.txt-inputBase");
            if (!input)
              return errorMsg(`Input field not found for delivery ${i + 1}.`);

            setReactInputValue(input, message.fullAddresses[i]);
            const item = await waitForElement(
              ".ovr-overlay .row-base.row-hoverShade",
              10000,
            );
            if (!item)
              return errorMsg(
                `Overlay or its content did not appear for delivery ${i + 1}.`,
              );
            item.click();

            document.body.dispatchEvent(
              new KeyboardEvent("keydown", {
                bubbles: true,
                cancelable: true,
                keyCode: 27,
                key: "Escape",
                code: "Escape",
              }),
            );
            if (!(await waitForElementToDisappear(".ovr-overlay", 5000)))
              return errorMsg(
                `Overlay did not disappear for delivery ${i + 1}.`,
              );
          }
          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "fill_schedule_fields") {
      (async () => {
        const { arriveEarly, arriveLate, stopCount } = message;
        const earlyFields = document.querySelectorAll(
          '[id="textboxSchedArriveEarly"]',
        );
        const lateFields = document.querySelectorAll(
          '[id="textboxSchedArriveLate"]',
        );
        if (
          earlyFields.length < stopCount + 1 ||
          lateFields.length < stopCount + 1
        ) {
          sendResponse({
            status: "failure",
            error: "Not enough schedule fields found.",
          });
          return;
        }
        for (let i = 0; i < stopCount; i++) {
          const earlyInput = earlyFields[i + 1].querySelector(
            "input.txt-inputBase",
          );
          const lateInput = lateFields[i + 1].querySelector(
            "input.txt-inputBase",
          );
          if (earlyInput) setReactInputValue(earlyInput, arriveEarly);
          if (lateInput) setReactInputValue(lateInput, arriveLate);
        }
        sendResponse({ status: "success" });
      })();
      return true;
    } else if (message.action === "fill_detail_fields") {
      (async () => {
        const { detailFieldsData } = message;
        const groups = {
          locationCode: document.querySelectorAll('[id="textboxLocationCode"]'),
          locationName: document.querySelectorAll('[id="textboxLocationName"]'),
          address1: document.querySelectorAll('[id="textboxAddress"]'),
          address2: document.querySelectorAll('[id="textboxAddress2"]'),
          cityStateZip: document.querySelectorAll('[id="citystate"]'),
        };
        for (let i = 0; i < detailFieldsData.length; i++) {
          const data = detailFieldsData[i];
          const index = i + 1;
          if (groups.locationCode[index])
            setReactInputValue(
              groups.locationCode[index].querySelector("input.txt-inputBase"),
              data.locationCode,
            );
          if (groups.locationName[index])
            setReactInputValue(
              groups.locationName[index].querySelector("input.txt-inputBase"),
              data.locationName,
            );
          if (groups.address1[index])
            setReactInputValue(
              groups.address1[index].querySelector("input.txt-inputBase"),
              data.address1,
            );
          if (data.address2 && groups.address2[index])
            setReactInputValue(
              groups.address2[index].querySelector("input.txt-inputBase"),
              data.address2,
            );
          if (groups.cityStateZip[index])
            setReactInputValue(
              groups.cityStateZip[index].querySelector("input.txt-inputBase"),
              data.cityStateZip,
            );
        }
        sendResponse({ status: "success" });
      })();
      return true;
    } else if (message.action === "fill_reference_fields") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_reference_fields Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const refButton = findReferenceParent("Reference Numbers");
          if (!refButton)
            return errorMsg("Could not find 'Reference Numbers' button.");
          refButton.click();
          const referenceTable = await waitForElement(
            "#tableStopReferenceNumbersQuickAddTableRow",
            10000,
          ); // Added timeout
          if (!referenceTable)
            return errorMsg(
              "Timed out waiting for Reference Numbers table to appear.",
            ); // Added check

          for (let i = 0; i < message.stops.length; i++) {
            if (i > 0) {
              const addButton = document.getElementById("quickAddButton");
              if (!addButton) return errorMsg("'quickAddButton' not found.");
              addButton.click();
              await new Promise((resolve) => setTimeout(resolve, 500));
            }

            const refRows = document.querySelectorAll(
              "#tableStopReferenceNumbers .row-hoverShade",
            );
            const currentRow = refRows[i];
            if (!currentRow) return errorMsg(`Reference row ${i} not found.`);

            const typeInput = currentRow.querySelector(
              "#textboxReferenceQual input.txt-inputBase",
            );
            if (!typeInput)
              return errorMsg(`Type input not found for ref ${i}.`);
            setReactInputValue(typeInput, "Pickup Number");

            const refNumInput = currentRow.querySelector(
              "#textboxReferenceNumber input.txt-inputBase",
            );
            if (!refNumInput)
              return errorMsg(`Ref Number input not found for ref ${i}.`);
            setReactInputValue(refNumInput, message.stops[i].po_number);

            const sendToDriverDiv = currentRow.querySelector(
              "#textboxSendToDriver",
            );
            if (!sendToDriverDiv)
              return errorMsg(`Send to Driver div not found for ref ${i}.`);
            sendToDriverDiv.querySelector("input.txt-inputBase").click();

            const overlay = await waitForElement(".ovr-overlay");
            if (!overlay)
              return errorMsg(
                `'Send to Driver' overlay did not appear for ref ${i}.`,
              );

            const yesOption = Array.from(
              overlay.querySelectorAll(".row-base"),
            ).find((opt) => opt.textContent.trim() === "Yes");
            if (!yesOption)
              return errorMsg(`'Yes' option not found for ref ${i}.`);

            yesOption.click();
            await waitForElementToDisappear(".ovr-overlay");
          }
          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    }
  });
}
