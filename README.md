# TMS Browser Automation Chrome Extension

A custom Chrome extension designed to automate high-volume order data entry workflows inside the TMS web interface.

The extension provides one-click autofill capabilities, allowing operations teams to populate order forms quickly and accurately while preserving existing user workflows. It reduces repetitive manual entry, improves data consistency, and increases efficiency for transportation operations teams handling large volumes of orders.

▶️ **Project Demo:** https://www.loom.com/share/52940a4b438540b8b54cf685124eabbe

## Overview

Transportation operations teams often spend significant time manually entering shipment information into TMS platforms. Even when structured order data is available, copying information between systems creates delays, increases error rates, and limits scalability.

This Chrome extension solves that problem by automating repetitive browser interactions directly within the TMS web application.

The system enables users to:

- Load structured order information
- Automatically populate TMS order forms
- Reduce repetitive keyboard input
- Support bulk processing workflows
- Maintain consistency with existing operational processes

---

## Key Features

## One-Click Order Autofill

The extension injects automation capabilities directly into the TMS web interface.

Users can:

- Select an order record
- Trigger autofill
- Automatically populate required fields
- Review and submit through existing workflows

This keeps operators in control while eliminating repetitive data entry.

---

## Browser-Based Workflow Integration

The extension works within existing TMS screens without requiring changes to the underlying TMS platform.

Supported workflow examples:

- New Order creation
- Shipment entry forms
- Customer information fields
- Pickup and delivery details
- Commodity information
- Reference fields

---

## Bulk and Batch Processing

For high-volume operations, the extension supports processing multiple orders efficiently.

Capabilities include:

- Batch order handling
- Repeated form population
- Consistent field mapping
- Reduced operator workload

---

## Intelligent Field Mapping

The automation layer maps structured order data into corresponding TMS form fields.

Example:

Input data:

```json
{
  "customer": "ABC Logistics",
  "pickup_city": "Chicago",
  "delivery_city": "Dallas",
  "commodity": "Industrial Equipment"
}
