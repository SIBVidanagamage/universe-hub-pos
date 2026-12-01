import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { UNIVERSE_HUB_LOGO_DATA_URI } from './logoData.js';

/**
 * Shared Bill Printing & PDF Utility for Universe Hub POS
 * Supports Thermal (Xprinter XP-365B), Dot Matrix (EPSON LQ-310), PDF Download, and WhatsApp Sharing
 */

const formatBillDate = (dateString) => {
  const date = new Date(dateString || new Date().toISOString());
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const strTime = String(hours).padStart(2, '0') + ':' + minutes + ' ' + ampm;
  return `${day}/${month}/${year} ${strTime}`;
};

const normalizeWhatsAppPhone = (phone) => {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return '94' + digits.slice(1);
  if (digits.startsWith('94')) return digits;
  return digits.length === 9 ? '94' + digits : digits;
};

const getItemLineDetails = (item) => {
  const itemName = item.saleable?.name || item.name || 'Item';
  const warrantyMonths = item.saleable?.warranty_period_months;
  const priceAtSale = parseFloat(item.price_at_sale || 0);
  const discount = parseFloat(item.discount || 0);
  const quantity = parseInt(item.quantity || 1, 10);
  const itemTotal = (quantity * priceAtSale) - (discount * quantity);

  const notes = [];
  if (warrantyMonths && warrantyMonths > 0) {
    notes.push(`${warrantyMonths} Month${warrantyMonths > 1 ? 's' : ''} Warranty`);
  }
  if (item.sold_item_codes?.length) {
    notes.push(`Unit: ${item.sold_item_codes.join(', ')}`);
  }
  if (item.saleable?.serial_number) {
    notes.push(`S/N: ${item.saleable.serial_number}`);
  }
  if (item.saleable?.product_type === 'phone') {
    const specs = [
      item.saleable.phone_brand,
      item.saleable.phone_model,
      item.saleable.phone_color,
      item.saleable.phone_storage
    ].filter(Boolean).join(' ');
    if (specs) notes.push(specs);
    if (item.saleable.phone_imei) notes.push(`IMEI: ${item.saleable.phone_imei}`);
  }

  return { itemName, warrantyMonths, priceAtSale, discount, quantity, itemTotal, notes };
};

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

  const formattedDate = formatBillDate(saleData.created_at);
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

export const generateSaleBillPdf = (saleData) => {
  if (!saleData) {
    throw new Error('Sale data is required to generate PDF.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const formattedDate = formatBillDate(saleData.created_at);
  const items = saleData.items || [];
  const userName = saleData.user?.name || 'Cashier';
  const customerName = saleData.customer_name || 'Walk-in Customer';
  const hasWarranty = items.some((it) => Number(it.saleable?.warranty_period_months || 0) > 0);

  // Header & Logo
  try {
    doc.addImage(UNIVERSE_HUB_LOGO_DATA_URI, 'PNG', 14, 12, 30, 15);
  } catch (_) {
    // Fallback if running in headless environment without image decoder
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(25, 35, 65);
  doc.text('UNIVERSE HUB', 48, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80, 85, 95);
  doc.text('188/8 C, High Level Road, Maharagama', 48, 22.5);
  doc.text('Hotline: 074-021-9239', 48, 27.5);

  // Right-side Invoice Title Badge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(55, 48, 163);
  doc.text(hasWarranty ? 'WARRANTY INVOICE' : 'INVOICE', 196, 17, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(40, 40, 40);
  doc.text(`Invoice #: ${saleData.id}`, 196, 23, { align: 'right' });
  doc.text(`Date: ${formattedDate}`, 196, 28, { align: 'right' });

  // Divider
  doc.setDrawColor(210, 215, 225);
  doc.line(14, 33, 196, 33);

  // Customer & Billing Meta
  doc.setFontSize(9.5);
  doc.setTextColor(30, 30, 30);
  doc.setFont('helvetica', 'bold');
  doc.text('Billed To:', 14, 40);
  doc.setFont('helvetica', 'normal');
  doc.text(customerName, 34, 40);
  if (saleData.customer_phone) {
    doc.text(`Phone: ${saleData.customer_phone}`, 14, 45.5);
  }
  if (saleData.customer_email) {
    doc.text(`Email: ${saleData.customer_email}`, 14, saleData.customer_phone ? 50.5 : 45.5);
  }

  doc.setFont('helvetica', 'bold');
  doc.text('Cashier:', 140, 40);
  doc.setFont('helvetica', 'normal');
  doc.text(userName, 158, 40);

  const startY = saleData.customer_phone && saleData.customer_email ? 57 : (saleData.customer_phone || saleData.customer_email ? 52 : 47);

  // Items Table
  const tableRows = items.map((item, idx) => {
    const { itemName, priceAtSale, discount, quantity, itemTotal, notes } = getItemLineDetails(item);
    const nameCell = notes.length > 0 ? `${itemName}\n${notes.join(' | ')}` : itemName;
    return [
      idx + 1,
      nameCell,
      quantity,
      priceAtSale.toFixed(2),
      discount.toFixed(2),
      itemTotal.toFixed(2)
    ];
  });

  autoTable(doc, {
    startY,
    head: [['#', 'Item & Details', 'Qty', 'Price (LKR)', 'Disc. (LKR)', 'Total (LKR)']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: [49, 46, 129], textColor: 255, fontSize: 9, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [30, 30, 30] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 14, halign: 'right' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 26, halign: 'right' },
      5: { cellWidth: 30, halign: 'right', fontStyle: 'bold' }
    },
    margin: { left: 14, right: 14 }
  });

  let currentY = (doc.lastAutoTable?.finalY || startY + 20) + 8;

  // Exchange Phone Details (if any)
  if (parseFloat(saleData.exchange_value || 0) > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Exchange Device:', 14, currentY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const exchangeSummary = [
      `${saleData.exchange_phone_brand || '-'} ${saleData.exchange_phone_model || ''}`.trim(),
      saleData.exchange_phone_color ? `Color: ${saleData.exchange_phone_color}` : '',
      saleData.exchange_phone_storage ? `Storage: ${saleData.exchange_phone_storage}` : '',
      saleData.exchange_phone_imei ? `IMEI: ${saleData.exchange_phone_imei}` : ''
    ].filter(Boolean).join(' | ');
    doc.text(exchangeSummary, 14, currentY + 5);
    currentY += 13;
  }

  // Totals Summary Box
  const subtotalVal = parseFloat(saleData.subtotal || 0).toFixed(2);
  const discountVal = parseFloat(saleData.discount || 0).toFixed(2);
  const exchangeVal = parseFloat(saleData.exchange_value || 0).toFixed(2);
  const totalVal = parseFloat(saleData.total || 0).toFixed(2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Subtotal:', 150, currentY, { align: 'right' });
  doc.text(`LKR ${subtotalVal}`, 196, currentY, { align: 'right' });

  doc.text('Total Discount:', 150, currentY + 5.5, { align: 'right' });
  doc.text(`LKR ${discountVal}`, 196, currentY + 5.5, { align: 'right' });

  doc.text('Exchange Device:', 150, currentY + 11, { align: 'right' });
  doc.text(`- LKR ${exchangeVal}`, 196, currentY + 11, { align: 'right' });

  doc.setDrawColor(180, 185, 195);
  doc.line(120, currentY + 14.5, 196, currentY + 14.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(25, 35, 65);
  doc.text('Grand Total:', 150, currentY + 21, { align: 'right' });
  doc.text(`LKR ${totalVal}`, 196, currentY + 21, { align: 'right' });

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(110, 115, 125);
  doc.text('Thank you for shopping with Universe Hub! Keep this PDF invoice for warranty claims & inquiries.', 105, 282, { align: 'center' });

  return {
    doc,
    fileName: `UniverseHub_Invoice_${saleData.id}.pdf`
  };
};

export const downloadSaleBillPdf = (saleData, toastFn = null) => {
  if (!saleData) return null;
  const { doc, fileName } = generateSaleBillPdf(saleData);
  doc.save(fileName);
  if (toastFn) {
    toastFn({
      title: 'PDF Downloaded',
      description: `Invoice #${saleData.id} saved as ${fileName}.`
    });
  }
  return fileName;
};

export const shareSaleBillWhatsApp = (saleData, toastFn = null) => {
  if (!saleData) return null;
  const { doc, fileName } = generateSaleBillPdf(saleData);
  doc.save(fileName);

  const formattedDate = formatBillDate(saleData.created_at);
  const customerName = saleData.customer_name || 'Customer';
  const items = saleData.items || [];
  const itemLines = items.map((item, idx) => {
    const { itemName, warrantyMonths, quantity, itemTotal } = getItemLineDetails(item);
    const warrantySuffix = warrantyMonths && warrantyMonths > 0 ? ` (${warrantyMonths}M Warranty)` : '';
    return `${idx + 1}. ${itemName}${warrantySuffix} x${quantity} - LKR ${itemTotal.toFixed(2)}`;
  }).join('\n');

  const msg = [
    `*UNIVERSE HUB - INVOICE #${saleData.id}*`,
    `Hello ${customerName}, thank you for shopping with us!`,
    ``,
    `*Date:* ${formattedDate}`,
    `*Items:*`,
    itemLines,
    ``,
    `*Grand Total: LKR ${parseFloat(saleData.total || 0).toFixed(2)}*`,
    ``,
    `Your PDF invoice (${fileName}) is attached. Keep it safe for warranty & support.`,
    `188/8 C, High Level Road, Maharagama | 074-021-9239`
  ].join('\n');

  const waPhone = normalizeWhatsAppPhone(saleData.customer_phone);
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;

  window.open(waUrl, '_blank');

  if (toastFn) {
    toastFn({
      title: 'PDF Downloaded & WhatsApp Opened',
      description: `${fileName} downloaded! Attach the PDF in the opened WhatsApp chat${waPhone ? '' : ' after selecting the contact'}.`
    });
  }
  return { fileName, waUrl };
};
