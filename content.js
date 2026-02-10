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
        const elements = document.querySelectorAll(selector);
        for (const element of elements) {
          if (element && window.getComputedStyle(element).display !== "none") {
            clearInterval(interval);
            return resolve(element);
          }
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

          const overlay = await waitForElement(".ovr-overlay", 10000);
          if (!overlay)
            return errorMsg(
              "Pickup location overlay or its content did not appear.",
            );

          const allOptions = overlay.querySelectorAll(
            ".row-base.row-hoverShade",
          );
          if (allOptions.length === 0) {
            return errorMsg("No location options found in the overlay.");
          }

          // Find the correct option by matching the address number and street name
          const addressParts = message.pickupAddress.split(" ");
          const numberPart = addressParts.length > 0 ? addressParts[0] : "";
          const streetPart = addressParts.length > 1 ? addressParts[1] : "";

          const targetOption = Array.from(allOptions).find((opt) => {
            const addressElement = opt.querySelector("#labelAddress1");
            if (!addressElement) return false;
            const elementAddress = addressElement.textContent;
            return (
              elementAddress.includes(numberPart) &&
              elementAddress.includes(streetPart)
            );
          });

          if (!targetOption) {
            return errorMsg(
              `Could not find location matching '${message.pickupAddress}'`,
            );
          }

          targetOption.click();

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
        const errorMsg = (msg) => {
          console.error(`fill_schedule_fields Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const { schedules } = message; // Expect an array of schedule objects

          const earlyFields = document.querySelectorAll(
            '[id="textboxSchedArriveEarly"]',
          );
          const lateFields = document.querySelectorAll(
            '[id="textboxSchedArriveLate"]',
          );

          if (
            earlyFields.length < schedules.length + 1 ||
            lateFields.length < schedules.length + 1
          ) {
            console.log("Early fields length: ", earlyFields.length);
            console.log("Late fields length: ", lateFields.length);
            console.log("Schedule Length: ", schedules.length);
            return errorMsg("Not enough schedule fields found for all stops.");
          }

          for (let i = 0; i < schedules.length; i++) {
            const schedule = schedules[i];
            const earlyInput = earlyFields[i + 1].querySelector(
              "input.txt-inputBase",
            );
            const lateInput = lateFields[i + 1].querySelector(
              "input.txt-inputBase",
            );
            if (earlyInput)
              setReactInputValue(earlyInput, schedule.arriveEarly);
            if (lateInput) setReactInputValue(lateInput, schedule.arriveLate);
          }
          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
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
            // On each iteration, we target the single quick-add row.
            const quickAddRow = document.getElementById(
              "tableStopReferenceNumbersQuickAddTableRow",
            );
            if (!quickAddRow)
              return errorMsg("Reference number quick add row not found.");

            const typeInput = quickAddRow.querySelector(
              "#textboxReferenceQual input.txt-inputBase",
            );
            if (!typeInput)
              return errorMsg(`Type input not found for ref ${i}.`);
            setReactInputValue(typeInput, "Pickup Number");

            // Handle 'Pickup Number' overlay
            const typeOverlay = await waitForElement(".ovr-overlay", 5000);
            if (!typeOverlay)
              return errorMsg(
                `Type selection overlay did not appear for ref ${i}.`,
              );
            const pickupOption = Array.from(
              typeOverlay.querySelectorAll(".row-base"),
            ).find((opt) => opt.textContent.trim().includes("Pickup Number"));
            if (!pickupOption)
              return errorMsg(`'Pickup Number' option not found for ref ${i}.`);
            pickupOption.click();
            await waitForElementToDisappear(".ovr-overlay", 5000);
            await new Promise((resolve) => setTimeout(resolve, 500)); // Pause after overlay closes

            // Fill the rest of the inputs in the quick-add row
            const refNumInput = quickAddRow.querySelector(
              "#textboxReferenceNumber input.txt-inputBase",
            );
            if (!refNumInput)
              return errorMsg(`Ref Number input not found for ref ${i}.`);
            setReactInputValue(refNumInput, message.stops[i].po_number);

            const sendToDriverDiv = quickAddRow.querySelector(
              "#textboxSendToDriver",
            );
            if (!sendToDriverDiv)
              return errorMsg(`Send to Driver div not found for ref ${i}.`);
            sendToDriverDiv.querySelector("button.btn-base").click();

            // Handle 'Send to Driver' overlay with the custom wait
            let overlay = null;
            let attempts = 0;
            const maxAttempts = 20; // 5 seconds
            await new Promise((resolve) => {
              const poll = setInterval(() => {
                const overlays = document.querySelectorAll(".ovr-overlay");
                for (const o of overlays) {
                  if (window.getComputedStyle(o).display !== "none") {
                    const yesOption = Array.from(
                      o.querySelectorAll(".lbl-base"),
                    ).find((opt) => opt.textContent.trim() === "Yes");
                    if (yesOption) {
                      overlay = o;
                      clearInterval(poll);
                      return resolve();
                    }
                  }
                }
                attempts++;
                if (attempts >= maxAttempts) {
                  clearInterval(poll);
                  resolve();
                }
              }, 250);
            });
            if (!overlay)
              return errorMsg(
                `'Send to Driver' overlay did not appear for ref ${i}.`,
              );

            const yesOption = Array.from(
              overlay.querySelectorAll(".lbl-base"),
            ).find((opt) => opt.textContent.trim() === "Yes");
            if (!yesOption)
              return errorMsg(`'Yes' option not found for ref ${i}.`);
            yesOption.click();
            await waitForElementToDisappear(".ovr-overlay");

            // Click the 'Add' button to submit the reference number
            const addButton = document.getElementById("quickAddButton");
            if (!addButton) return errorMsg("'quickAddButton' not found.");
            addButton.click();

            // Wait for the new *display* row to appear in the tbody
            const expectedDisplayRows = i + 1;
            let displayAttempts = 0;
            const maxDisplayAttempts = 40; // 10 seconds
            await new Promise((resolve, reject) => {
              const poll = setInterval(() => {
                // Display rows are '.row-hoverShade' inside 'tbody'
                const displayRows = document.querySelectorAll(
                  "#tableStopReferenceNumbers tbody .row-hoverShade",
                );
                if (displayRows.length >= expectedDisplayRows) {
                  clearInterval(poll);
                  resolve();
                } else {
                  displayAttempts++;
                  if (displayAttempts >= maxDisplayAttempts) {
                    clearInterval(poll);
                    reject(
                      new Error(
                        `Timed out waiting for reference display row ${i} to appear.`,
                      ),
                    );
                  }
                }
              }, 250);
            });
          }
          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "fill_commodity_field") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_commodity_field Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const parentElement = document.getElementById("textboxCommodityId");
          if (!parentElement)
            return errorMsg("Commodity field parent not found.");
          const inputField = parentElement.querySelector("input.txt-inputBase");
          if (!inputField) return errorMsg("Commodity input field not found.");

          setReactInputValue(inputField, message.commodityId);

          const commodityItem = await waitForElement(
            ".ovr-overlay .row-base.row-hoverShade",
            10000,
          );
          if (!commodityItem)
            return errorMsg(
              "Commodity overlay or its content did not appear within the time limit.",
            );

          commodityItem.click();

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
            return errorMsg("Commodity overlay did not disappear after click.");
          }

          // Find and fill the sibling Weight field
          const commodityParent = document.getElementById("textboxCommodityId");
          const fieldContainer = commodityParent.parentElement;
          const weightParent = fieldContainer.querySelector("#textboxWeight");

          if (!weightParent)
            return errorMsg("Could not find sibling Weight field.");

          const weightInput = weightParent.querySelector("input.txt-inputBase");
          if (!weightInput) return errorMsg("Weight input field not found.");

          setReactInputValue(weightInput, message.commodityWeight);

          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "fill_equipment_type_field") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_equipment_type_field Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const parentElement = document.getElementById(
            "textboxEquipmentTypeIdEquipment",
          );
          if (!parentElement)
            return errorMsg("Equipment Type field parent not found.");
          const inputField = parentElement.querySelector("input.txt-inputBase");
          if (!inputField)
            return errorMsg("Equipment Type input field not found.");

          setReactInputValue(inputField, message.equipmentTypeId);

          const overlay = await waitForElement(".ovr-overlay", 10000);
          if (!overlay)
            return errorMsg(
              "Equipment Type overlay did not appear within the time limit.",
            );

          const allOptions = overlay.querySelectorAll(
            ".row-base.row-hoverShade",
          );
          const targetOption = Array.from(allOptions).find((opt) =>
            opt.textContent.includes("Van (DAT)"),
          );

          if (!targetOption) {
            return errorMsg(
              "Could not find 'Van (DAT)' option in the overlay.",
            );
          }

          targetOption.click();

          if (!(await waitForElementToDisappear(".ovr-overlay", 5000))) {
            return errorMsg(
              "Equipment Type overlay did not disappear after click.",
            );
          }
          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    } else if (message.action === "fill_freight_charge_fields") {
      (async () => {
        const errorMsg = (msg) => {
          console.error(`fill_freight_charge_fields Error: ${msg}`);
          sendResponse({ status: "failure", error: msg });
        };
        try {
          const freightChargePanel =
            document.getElementById("panelFreightCharge");
          if (!freightChargePanel)
            return errorMsg("Freight charge panel not found.");

          // Step 1: Select Method for the FIRST time
          const methodContainer =
            freightChargePanel.querySelector("#textboxRateType");
          if (!methodContainer)
            return errorMsg("Method field container not found.");
          const methodButton = methodContainer.querySelector("button.btn-base");
          if (!methodButton)
            return errorMsg("Method dropdown button not found.");
          methodButton.click();

          let overlay = await waitForElement(".ovr-overlay", 10000);
          if (!overlay)
            return errorMsg("Method overlay (first attempt) did not appear.");

          let flatAmountOption = Array.from(
            overlay.querySelectorAll(".lbl-base"),
          ).find((opt) => opt.textContent.trim() === "Flat Amount");

          if (!flatAmountOption)
            return errorMsg("'Flat Amount' option not found (first attempt).");
          flatAmountOption.click();
          await waitForElementToDisappear(".ovr-overlay", 5000);

          // Step 2: Fill Rate
          const rateContainer =
            freightChargePanel.querySelector("#textboxRate");
          if (!rateContainer)
            return errorMsg("Rate field container not found.");
          const rateInput = rateContainer.querySelector("input.txt-inputBase");
          if (!rateInput) return errorMsg("Rate input field not found.");
          setReactInputValue(rateInput, "1500");

          // Step 3: Select Method for the SECOND time
          if (!methodButton)
            return errorMsg(
              "Method dropdown button not found for second attempt.",
            );
          methodButton.click();

          overlay = await waitForElement(".ovr-overlay", 10000);
          if (!overlay)
            return errorMsg("Method overlay (second attempt) did not appear.");

          flatAmountOption = Array.from(
            overlay.querySelectorAll(".lbl-base"),
          ).find((opt) => opt.textContent.trim() === "Flat Amount");

          if (!flatAmountOption)
            return errorMsg("'Flat Amount' option not found (second attempt).");
          flatAmountOption.click();
          await waitForElementToDisappear(".ovr-overlay", 5000);

          sendResponse({ status: "success" });
        } catch (e) {
          errorMsg(e.message);
        }
      })();
      return true;
    }
  });
}
