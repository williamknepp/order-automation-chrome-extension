// content.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'fill_fields') {
        console.log("Content script: Received 'fill_fields' message.");
        console.log("Content script: Field descriptions:", message.fieldDescriptions);
        const fieldDescriptions = message.fieldDescriptions;
        fillInputFields(fieldDescriptions);
        sendResponse({ status: 'fields_filled', message: 'Fields filling attempted.' });
    } else if (message.action === 'get_session_data') {
        console.log("Content script: Received 'get_session_data' message.");
        const authToken = sessionStorage.getItem('auth-token');
        const instanceIdentifier = sessionStorage.getItem('instanceIdentifier');
        sendResponse({ authToken: authToken, instanceIdentifier: instanceIdentifier });
    } else if (message.action === 'click_add_stop_button') {
        console.log(`Content script: Received 'click_add_stop_button' message. Clicks: ${message.clicks}`);
        const button = document.getElementById('buttonAddAnotherStop');
        if (button) {
            let clickedCount = 0;
            for (let i = 0; i < message.clicks; i++) {
                button.click();
                clickedCount++;
                console.log(`Content script: Clicked "Add Another Stop" button ${clickedCount} time(s).`);
            }
            sendResponse({ status: 'success', clickedCount: clickedCount });
        } else {
            console.error("Content script: 'buttonAddAnotherStop' not found.");
            sendResponse({ status: 'failure', error: 'Button not found' });
        }
    } else if (message.action === 'fill_location_fields') {
        console.log(`Content script: Received 'fill_location_fields' message. Filling ${message.fullAddresses.length} fields.`);
        let success = true;
        const locationInputFields = document.querySelectorAll('[id="textboxLocationId"]');
        
        if (locationInputFields.length === 0) {
            console.error("Content script: No elements with id 'textboxLocationId' found.");
            sendResponse({ status: 'failure', error: 'No location input fields found.' });
            return;
        }

        message.fullAddresses.forEach((address, index) => {
            const inputField = locationInputFields[index];
            if (inputField) {
                inputField.value = address;
                inputField.dispatchEvent(new Event('input', { bubbles: true }));
                inputField.dispatchEvent(new Event('change', { bubbles: true }));
                console.log(`Content script: Filled location input field ${index} with ${address}`);
            } else {
                console.warn(`Content script: Not enough location input fields found for address at index ${index}.`);
                success = false;
            }
        });
        sendResponse({ status: success ? 'success' : 'failure' });
    }
});

function fillInputFields(fieldDescriptions) {
    console.log("Content script: Starting to fill input fields...");
    fieldDescriptions.forEach(field => {
        console.log(`Content script: Processing field: ${field.field}`);
        const parentElement = document.getElementById(field.parent_id);
        if (parentElement) {
            console.log(`Content script: Parent element '${field.parent_id}' found.`);
            const inputField = parentElement.querySelector(`.${field.input_class}`) || parentElement.querySelector('input');

            if (inputField) {
                console.log(`Content script: Input field found for '${field.field}'.`);
                let randomData = '';
                if (field.field === 'customer') {
                    randomData = 'Test Customer ' + Math.floor(Math.random() * 1000);
                } else if (field.field === 'mode') {
                    const modes = ['pickup', 'delivery', 'return'];
                    randomData = modes[Math.floor(Math.random() * modes.length)];
                } else {
                    randomData = 'Random Data ' + Math.floor(Math.random() * 1000);
                }
                inputField.value = randomData;
                console.log(`Content script: Filled '${field.field}' with data: '${randomData}'`);

                inputField.dispatchEvent(new Event('input', { bubbles: true }));
                inputField.dispatchEvent(new Event('change', { bubbles: true }));
                console.log(`Content script: Dispatched 'input' and 'change' events for '${field.field}'.`);
            } else {
                console.warn(`Content script: Input field with class '${field.input_class}' or generic 'input' not found within parent '${field.parent_id}' for field '${field.field}'.`);
            }
        } else {
            console.warn(`Content script: Parent element with ID '${field.parent_id}' not found for field '${field.field}'.`);
        }
    });
    console.log("Content script: Finished attempting to fill input fields.");
}
