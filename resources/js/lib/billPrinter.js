import { UNIVERSE_HUB_LOGO_DATA_URI } from './logoData.js';

/**
 * Shared Bill Printing Utility for Universe Hub POS
 * Supports Thermal (Xprinter XP-365B) and Dot Matrix (EPSON LQ-310)
 */

const resolveQzPrinterName = async (printerType) => {
  const defaultName = printerType === 'thermal' ? 'Xprinter XP-365B' : 'EPSON LQ-310';
  const keywords = printerType === 'thermal'
    ? ['xp-365b', 'xprinter']
    : ['lq-310', 'epson'];

  const printers = await window.qz.printers.find();
  if (!Array.isArray(printers) || printers.length === 0) {
    throw new Error(`No printers found in QZ Tray (expected ${defaultName}).`);
  }

  const exact = printers.find((p) => p.toLowerCase() === defaultName.toLowerCase());
  if (exact) return exact;

  for (const kw of keywords) {
    const match = printers.find((p) => p.toLowerCase().includes(kw));
    if (match) return match;
  }

  throw new Error(`${defaultName} not found. Installed printers: ${printers.join(', ')}`);
};

export const printSaleBill = async (saleData, printerType = 'thermal', printFn = null, toastFn = null) => {
  if (!saleData) return;

  const printerName = printerType === 'thermal' ? "Xprinter XP-365B" : "EPSON LQ-310";

  const formatDate = (dateString) => {
    if (!dateString) {
      dateString = new Date().toISOString();
    }
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const strTime = String(hours).padStart(2, '0') + ':' + minutes + ' ' + ampm;
    return `${day}/${month}/${year} ${strTime}`;
  };

  const formattedDate = formatDate(saleData.created_at);
  const items = saleData.items || [];
  const userName = saleData.user?.name || 'Cashier';
  const customerName = saleData.customer_name || 'Walk-in Customer';

  const billItemsHtml = items.map((item, index) => {
    const itemName = item.saleable?.name || item.name || 'Item';
    const warrantyMonths = item.saleable?.warranty_period_months;
    const warrantyText = warrantyMonths && warrantyMonths > 0
      ? `<br><small style="font-size: 8pt;">(${warrantyMonths} Month${warrantyMonths > 1 ? 's' : ''} Warranty)</small>`
      : '';
    const unitCodeText = item.sold_item_codes?.length
      ? `<br><small style="font-size: 8pt;">Unit: ${item.sold_item_codes.join(', ')}</small>`
      : '';
    const serialNumberText = item.saleable?.serial_number
      ? `<br><small style="font-size: 8pt;">S/N: ${item.saleable.serial_number}</small>`
      : '';
    const phoneDetails = item.saleable?.product_type === 'phone'
      ? `<br><small style="font-size: 8pt;">${item.saleable.phone_brand || ''} ${item.saleable.phone_model || ''} | ${item.saleable.phone_color || ''} | ${item.saleable.phone_storage || ''} <br> IMEI: ${item.saleable.phone_imei || ''}</small>`
      : '';
    const priceAtSale = parseFloat(item.price_at_sale || 0);
    const discount = parseFloat(item.discount || 0);
    const quantity = parseInt(item.quantity || 1, 10);
    const itemSubtotal = quantity * priceAtSale;
    const itemDiscount = discount * quantity;
    const itemTotal = itemSubtotal - itemDiscount;

    return `
      <tr>
        <td style="padding: 2px; text-align: left; vertical-align: top;">${index + 1}.</td>
        <td style="padding: 2px; text-align: left; word-break: break-all;">
          ${itemName}
          ${warrantyText}
          ${unitCodeText}
          ${serialNumberText}
          ${phoneDetails}
        </td>
        <td style="padding: 2px; text-align: right; vertical-align: top;">${quantity}</td>
        <td style="padding: 2px; text-align: right; vertical-align: top;">${priceAtSale.toFixed(2)}</td>
        <td style="padding: 2px; text-align: right; vertical-align: top;">${discount.toFixed(2)}</td>
        <td style="padding: 2px; text-align: right; vertical-align: top;">${itemTotal.toFixed(2)}</td>
      </tr>
    `;
  }).join('');

  const hasExchangePhone = parseFloat(saleData.exchange_value || 0) > 0;
  const exchangePhoneHtml = hasExchangePhone ? `
    <table style="width: 100%; font-size: 8pt; margin-top: 10px; border-collapse: collapse;">
      <tr>
        <td colspan="2" style="padding: 3px 5px;"><strong>Exchange Device</strong></td>
      </tr>
      <tr>
        <td style="padding: 3px 5px;">${saleData.exchange_phone_brand || '-'} ${saleData.exchange_phone_model || ''}</td>
        <td style="padding: 3px 5px;">Color: ${saleData.exchange_phone_color || '-'} | Storage: ${saleData.exchange_phone_storage || '-'}</td>
      </tr>
      <tr>
        <td colspan="2" style="padding: 3px 5px;">IMEI: ${saleData.exchange_phone_imei || '-'}</td>
      </tr>
    </table>` : '';

  let billHtml = '';

  if (printerType === 'thermal') {
    // --- THERMAL RECEIPT FORMAT (Xprinter XP-365B) ---
    const thermalItemsHtml = items.map((item) => {
      const itemName = item.saleable?.name || item.name || 'Item';
      const priceAtSale = parseFloat(item.price_at_sale || 0);
      const discount = parseFloat(item.discount || 0);
      const quantity = parseInt(item.quantity || 1, 10);
      const itemTotal = (quantity * priceAtSale) - (discount * quantity);
      const serialText = item.saleable?.serial_number ? `<br><small style="font-size: 7pt;">S/N: ${item.saleable.serial_number}</small>` : '';

      return `
        <tr>
          <td style="padding: 2px 0; border-bottom: 1px dotted #ccc;" colspan="4">
            ${itemName}
            ${item.sold_item_codes?.length ? `<br><small style="font-size: 7pt;">SN: ${item.sold_item_codes.join(', ')}</small>` : ''}
            ${serialText}
          </td>
        </tr>
        <tr>
          <td style="padding: 2px 0; text-align: left;">${quantity}</td>
          <td style="padding: 2px 0; text-align: right;">${priceAtSale.toFixed(2)}</td>
          <td style="padding: 2px 0; text-align: right;">${discount.toFixed(2)}</td>
          <td style="padding: 2px 0; text-align: right;">${itemTotal.toFixed(2)}</td>
        </tr>
      `;
    }).join('');

    billHtml = `
      <html>
        <head>
          <style>
            @page { margin: 0; size: 76mm auto; }
            body { font-family: Arial, sans-serif; font-size: 9pt; width: 72mm; margin: 0 auto; padding: 2mm 0; }
          </style>
        </head>
        <body>
          <div style="text-align: center; margin-bottom: 5px;">
            <h1 style="font-size: 14pt; margin: 0; font-weight: bold;">UNIVERSE HUB</h1>
            <p style="margin: 0; font-size: 8pt;">188/8 C, High Level Road, Maharagama</p>
            <p style="margin: 0; font-size: 8pt;">Phone: 074-021-9239</p>
          </div>
          <div style="text-align: center; border-top: 1px dashed black; border-bottom: 1px dashed black; padding: 2px 0; margin-bottom: 5px;">
            <strong>RECEIPT</strong>
          </div>
          <table style="width: 100%; font-size: 8pt; margin-bottom: 5px;">
            <tr><td style="text-align: left;"><strong>Inv #:</strong> ${saleData.id}</td><td style="text-align: right;">${formattedDate}</td></tr>
            <tr><td style="text-align: left;"><strong>Cashier:</strong> ${userName}</td><td style="text-align: right;"><strong>Cust:</strong> ${customerName}</td></tr>
          </table>
          <table style="width: 100%; font-size: 8pt; border-collapse: collapse;">
            <thead>
              <tr>
                <th style="text-align: left; padding: 2px 0; border-bottom: 1px solid black; border-top: 1px solid black; width: 10%;">Qty</th>
                <th style="text-align: right; padding: 2px 0; border-bottom: 1px solid black; border-top: 1px solid black; width: 30%;">Price</th>
                <th style="text-align: right; padding: 2px 0; border-bottom: 1px solid black; border-top: 1px solid black; width: 30%;">Dis.</th>
                <th style="text-align: right; padding: 2px 0; border-bottom: 1px solid black; border-top: 1px solid black; width: 30%;">Total</th>
              </tr>
            </thead>
            <tbody>${thermalItemsHtml}</tbody>
          </table>
          <table style="width: 100%; margin-top: 5px; font-size: 8pt;">
            <tr><td style="text-align: right; padding-right: 10px;">Subtotal:</td><td style="text-align: right;">${parseFloat(saleData.subtotal || 0).toFixed(2)}</td></tr>
            <tr><td style="text-align: right; padding-right: 10px;">Discount:</td><td style="text-align: right;">${parseFloat(saleData.discount || 0).toFixed(2)}</td></tr>
            <tr><td style="text-align: right; padding-right: 10px;">Exch. Device:</td><td style="text-align: right;">${parseFloat(saleData.exchange_value || 0).toFixed(2)}</td></tr>
            <tr><td style="text-align: right; padding-right: 10px; font-size: 10pt; font-weight: bold;">Total:</td><td style="text-align: right; font-size: 10pt; font-weight: bold;">LKR ${parseFloat(saleData.total || 0).toFixed(2)}</td></tr>
          </table>
          <div style="text-align: center; margin-top: 10px; font-size: 8pt;">
            <p style="margin: 0;">Thank you for your purchase!</p>
            <p style="margin: 0; font-size: 7pt; margin-top: 5px;">Universe Hub • 074-021-9239</p>
          </div>
        </body>
      </html>`;
  } else {
    // --- EPSON DOT MATRIX FORMAT ---
    billHtml = `
      <html>
        <head>
          <style>
            @page { size: 9.5in 5.5in; margin: 0.25in; }
            body { font-family: 'Courier New', monospace; font-size: 10pt; width: 100%; margin: 0; padding: 0.1in; }
          </style>
        </head>
        <body style="font-family: 'Courier New', monospace; font-size: 10pt; width: 100%; padding: 0.1in;">
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
            <tr>
              <td style="width: 160px; vertical-align: top;"><img src="${UNIVERSE_HUB_LOGO_DATA_URI}" alt="Logo" style="width: 150px; height: auto;"/></td>
              <td style="vertical-align: top; padding-left: 15px;">
                <h1 style="font-size: 16pt; margin: 0; text-align: left;">UNIVERSE HUB</h1>
                <p style="margin: 0; text-align: left;">188/8 C, High Level Road, Maharagama</p>
                <p style="margin: 0; text-align: left;">Phone: 074-021-9239</p>
              </td>
            </tr>
          </table>
          <h2 style="font-size: 10pt; border-top: 1px dashed black; border-bottom: 1px dashed black; padding: 5px 0; text-align: center;">INVOICE</h2>
          <table style="width: 100%; font-size: 8pt; margin-top: 15px; border-collapse: collapse;">
            <tr>
              <td style="text-align: left; width: 50%; padding: 3px 5px;"><strong>Invoice #:</strong> ${saleData.id}</td>
              <td style="text-align: right; width: 50%; padding: 3px 180px 3px 5px;"><strong>Date:</strong> ${formattedDate}</td>
            </tr>
            <tr>
              <td style="text-align: left; width: 50%; padding: 3px 5px;"><strong>Cashier:</strong> ${userName}</td>
              <td style="text-align: right; width: 50%; word-break: break-all; padding: 3px 180px 3px 5px;"><strong>Customer:</strong> ${customerName}</td>
            </tr>
            ${saleData.customer_email || saleData.customer_phone ? `
            <tr>
              <td style="text-align: left; width: 50%; padding: 3px 5px;"><strong>Email:</strong> ${saleData.customer_email || '-'}</td>
              <td style="text-align: right; width: 50%; padding: 3px 180px 3px 5px;"><strong>Phone:</strong> ${saleData.customer_phone || '-'}</td>
            </tr>` : ''}
          </table>
          <hr style="border: 1px dashed black; margin-top: 10px;" />
          <table style="width: 100%;font-size: 8pt; margin-top: 10px; border-collapse: collapse;">
            <thead>
              <tr>
                <th style="text-align: left; padding: 2px; width: 5%;">#</th>
                <th style="text-align: left; padding: 2px; width: 30%;">Item</th>
                <th style="text-align: right; padding: 2px; width: 5%;">Qty</th>
                <th style="text-align: right; padding: 2px; width: 10%;">Price</th>
                <th style="text-align: right; padding: 2px; width: 10%;">Discount</th>
                <th style="text-align: right; padding: 2px; width: 10%;">Total</th>
              </tr>
            </thead>
            <tbody>${billItemsHtml}</tbody>
          </table>
          ${exchangePhoneHtml}
          <hr style="border: 1px dashed black; margin-top: 10px;" />
          <table style="width: 100%; margin-top: 10px; font-size: 8pt;">
            <tbody>
              <tr>
                <td style="text-align: right; font-size: 8pt; padding-right: 40px;">Subtotal:</td>
                <td style="text-align: right; font-size: 8pt; padding-right: 200px;">LKR ${parseFloat(saleData.subtotal || 0).toFixed(2)}</td>
              </tr>
              <tr>
                <td style="text-align: right; font-size: 8pt; padding-right: 40px;">Total Discount:</td>
                <td style="text-align: right; font-size: 8pt; padding-right: 200px;">LKR ${parseFloat(saleData.discount || 0).toFixed(2)}</td>
              </tr>
              <tr>
                <td style="text-align: right; font-size: 8pt; padding-right: 40px;">Exchange Device:</td>
                <td style="text-align: right; font-size: 8pt; padding-right: 200px;">LKR ${parseFloat(saleData.exchange_value || 0).toFixed(2)}</td>
              </tr>
              <tr>
                <td style="text-align: right; font-size: 10pt; padding-right: 40px; font-weight: bold;">Grand Total:</td>
                <td style="text-align: right; font-size: 10pt; padding-right: 200px; font-weight: bold;">LKR ${parseFloat(saleData.total || 0).toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
          <div style="text-align: center; margin-top: 20px;"><p>Thank you for your purchase!</p></div>
        </body>
      </html>`;
  }

  // Check if QZ Tray is available and printing function provided
  if (typeof window !== 'undefined' && window.qz && window.qz.websocket && printFn) {
    try {
      if (!window.qz.websocket.isActive()) {
        await window.qz.websocket.connect();
      }
      const matchedPrinter = await resolveQzPrinterName(printerType);
      const data = [{ type: 'html', format: 'plain', data: billHtml }];
      const config = window.qz.configs.create(matchedPrinter,
        printerType === 'thermal'
          ? { size: { width: 76 }, units: 'mm', margins: { top: 0, right: 0, bottom: 0, left: 0 } }
          : { size: { width: 9.5, height: 5.5 }, units: 'in', margins: { top: 0.25, right: 0.25, bottom: 0.25, left: 0.25 } }
      );

      await printFn(config, data);
      if (toastFn) toastFn({ title: "Printing Bill", description: `Invoice #${saleData.id} sent to ${matchedPrinter}.` });
      return;
    } catch (err) {
      console.error("QZ print failed:", err);
      if (toastFn) toastFn({ title: "QZ Print Error", description: `${err.message || `Could not send to ${printerName}`}. Opening browser print.`, variant: "destructive" });
    }
  }

  // Fallback: Browser Popup Print
  const printWindow = window.open('', '_blank', 'width=600,height=700');
  if (printWindow) {
    printWindow.document.write(billHtml);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
    if (toastFn) toastFn({ title: "Print Preview Opened", description: `Invoice #${saleData.id} opened for printing.` });
  } else {
    if (toastFn) toastFn({ title: "Print Blocked", description: "Pop-up was blocked. Please allow pop-ups for this site.", variant: "destructive" });
  }
};
