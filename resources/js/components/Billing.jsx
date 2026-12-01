import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { useInventory } from '@/hooks/useInventory';
import { useBundles } from '@/hooks/useBundles';
import { useSales } from '@/hooks/useSales';
import { useQZ } from '@/hooks/useQZ';
import { useAuth } from '@/hooks/useAuth';
import { ShoppingCart, Plus, Minus, Trash2, Receipt, History, Printer, Smartphone, Search, FileDown, MessageCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/lib/supabase';
import { printSaleBill, downloadSaleBillPdf, shareSaleBillWhatsApp } from '@/lib/billPrinter';

export function Billing() {
  const { inventory } = useInventory();
  const { bundles } = useBundles();
  // Get all sales data for the history section
  const { sales, addSale } = useSales();
  const { isConnected, connect, print } = useQZ();
  const { toast } = useToast();
  const { token } = useAuth();

  const [cart, setCart] = useState([]);
  const [customerTitle, setCustomerTitle] = useState('Mr.');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [sendEmailReceipt, setSendEmailReceipt] = useState(true);
  const [paymentCash, setPaymentCash] = useState(0);
  const [paymentCard, setPaymentCard] = useState(0);
  const [paymentTransfer, setPaymentTransfer] = useState(0);
  const [paymentKoko, setPaymentKoko] = useState(0);
  const [exchangeValue, setExchangeValue] = useState(0);
  const [exchangePhone, setExchangePhone] = useState({
    brand: '',
    model: '',
    color: '',
    imei: '',
    storage: '',
  });
  const barcodeInputRef = useRef();

  // Connect to QZ Tray on component mount
  useEffect(() => {
    if (!isConnected) connect();
  }, [connect, isConnected]);

  // Auto-fill customer details based on phone or email
  useEffect(() => {
    const searchCustomer = async () => {
      // Prioritize phone for search if both exist, otherwise use email
      const query = customerPhone || customerEmail;
      if (!query || query.length < 4) return; // Only search if length >= 4

      try {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .or(`phone.ilike.%${query}%,email.ilike.%${query}%`)
          .limit(1)
          .maybeSingle();

        if (data && !error) {
            // Only auto-fill if the current fields are empty or match the typed query
            // to avoid overwriting user input constantly
            if (!customerName || customerName === data.name.replace(/^(Mr\.|Mrs\.|Miss|Dr\.)\s+/, '')) {
              const nameParts = data.name.split(' ');
              if (['Mr.', 'Mrs.', 'Miss', 'Dr.'].includes(nameParts[0])) {
                setCustomerTitle(nameParts[0]);
                setCustomerName(nameParts.slice(1).join(' '));
              } else {
                setCustomerName(data.name);
              }
            }
            if (!customerEmail && data.email) setCustomerEmail(data.email);
            if (!customerPhone && data.phone) setCustomerPhone(data.phone);
        }
      } catch (error) {
        console.error("Error searching customer", error);
      }
    };

    const debounceTimer = setTimeout(searchCustomer, 500);
    return () => clearTimeout(debounceTimer);
  }, [customerPhone, customerEmail]);

  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, [isConnected, connect]);

  const addItemToCart = (item, type) => {
    if (!item) return;

    if (type === 'product' && (!item.quantity || item.quantity <= 0)) {
        toast({ title: "Out of Stock", description: `${item.name} is out of stock.`, variant: "destructive" });
        return;
    }

    const uniqueCartId = `${type}-${item.id}`;
    const existingItem = cart.find(cartItem => cartItem.uniqueCartId === uniqueCartId);

    if (existingItem) {
      if (type === 'product' && existingItem.quantity >= item.quantity) {
          toast({ title: "Stock Limit", description: `No more stock for ${item.name}.`, variant: "destructive" });
          return;
      }
      setCart(cart.map(cartItem =>
        cartItem.uniqueCartId === uniqueCartId
          ? { ...cartItem, quantity: cartItem.quantity + 1, itemCodes: [...(cartItem.itemCodes || []), ''] }
          : cartItem
      ));
    } else {
      setCart([...cart, {
          ...item,
          quantity: 1,
          type: type,
          sellingPrice: parseFloat(item.price || item.selling_price || item.sellingPrice),
          discount: 0, // Initialize discount for the item
          itemCodes: [item.phoneImei || ''],
          uniqueCartId: uniqueCartId
      }]);
    }
  };

  const handleBarcodeScan = (e) => {
      e.preventDefault();
      const rawBarcode = (barcodeInputRef.current?.value || '').trim();
      if (!rawBarcode) return;

      const clean = rawBarcode.toLowerCase();

      // 1. Exact match on barcode
      let product = inventory.find(item => String(item.barcode || '').trim().toLowerCase() === clean);

      // 2. Fallback: Exact match on SKU
      if (!product) {
          product = inventory.find(item => String(item.sku || '').trim().toLowerCase() === clean);
      }

      // 3. Fallback: Numeric match (in case leading zeros differ, e.g. "00082" vs "82")
      if (!product && /^\d+$/.test(clean)) {
          const num = parseInt(clean, 10);
          product = inventory.find(item => {
              const bNum = parseInt(item.barcode, 10);
              const sNum = parseInt(item.sku, 10);
              return (!isNaN(bNum) && bNum === num) || (!isNaN(sNum) && sNum === num);
          });
      }

      // 4. Fallback: Serial Number or Phone IMEI
      if (!product) {
          product = inventory.find(item =>
              (item.serialNumber && String(item.serialNumber).trim().toLowerCase() === clean) ||
              (item.phoneImei && String(item.phoneImei).trim().toLowerCase() === clean)
          );
      }

      if (product) {
          addItemToCart(product, 'product');
          if (barcodeInputRef.current) barcodeInputRef.current.value = '';
      } else {
          toast({ title: "Product Not Found", description: `No product found for barcode: ${rawBarcode}`, variant: "destructive" });
      }
  };

  const updateQuantity = (uniqueCartId, newQuantity) => {
    if (newQuantity < 0) return;
    if (newQuantity === 0) {
      removeFromCart(uniqueCartId);
      return;
    }
    setCart(cart.map(item => {
      if (item.uniqueCartId !== uniqueCartId) return item;

      if (item.type === 'product' && newQuantity > item.quantity) {
          toast({ title: "Stock Limit", description: `Cannot add more than available stock (${item.quantity}).`, variant: "destructive" });
          return item;
      }

      const currentCodes = item.itemCodes || [];
      const nextCodes = Array.from({ length: newQuantity }, (_, index) => currentCodes[index] || '');

      return { ...item, quantity: newQuantity, itemCodes: nextCodes };
    }));
  };

  const updateItemDiscount = (uniqueCartId, discountValue) => {
    // Allow empty string to be handled, default to 0 if not a valid number
    const newDiscount = discountValue === '' ? '' : (parseFloat(discountValue) || 0);
    setCart(cart.map(item =>
        item.uniqueCartId === uniqueCartId ? { ...item, discount: newDiscount } : item
    ));
  };

  const updateItemCode = (uniqueCartId, codeIndex, codeValue) => {
    setCart(cart.map(item => {
      if (item.uniqueCartId !== uniqueCartId) return item;

      const nextCodes = [...(item.itemCodes || [])];
      nextCodes[codeIndex] = codeValue;

      return { ...item, itemCodes: nextCodes };
    }));
  };

  const updateExchangePhone = (field, value) => {
    setExchangePhone(prev => ({ ...prev, [field]: value }));
  };

  const removeFromCart = (uniqueCartId) => {
    setCart(cart.filter(item => item.uniqueCartId !== uniqueCartId));
  };

  const calculateSubtotal = () => cart.reduce((sum, item) => sum + (item.sellingPrice * item.quantity), 0);
  const calculateTotalDiscount = () => cart.reduce((sum, item) => sum + ((parseFloat(item.discount) || 0) * item.quantity), 0);

  const subtotal = calculateSubtotal();
  const totalDiscount = calculateTotalDiscount();
  const exchangeCredit = parseFloat(exchangeValue) || 0;
  const grandTotal = Math.max(0, subtotal - totalDiscount - exchangeCredit);

  const [recentBillSearch, setRecentBillSearch] = useState('');

  const handlePrintBill = async (saleData, printerType = 'epson') => {
    await printSaleBill(saleData, printerType, print, toast);
  };

  const processSale = async (printerType) => {
    if (cart.length === 0) {
      toast({ title: "Empty Cart", variant: "destructive" });
      return;
    }

    if (exchangeCredit > 0) {
      const missingExchangeFields = [
        ['Brand', exchangePhone.brand],
        ['Model', exchangePhone.model],
        ['IMEI', exchangePhone.imei],
      ].filter(([, value]) => !String(value || '').trim());

      if (missingExchangeFields.length > 0) {
        toast({
          title: "Exchange Phone Details Required",
          description: `Enter ${missingExchangeFields.map(([label]) => label).join(', ')} for the exchange device.`,
          variant: "destructive",
        });
        return;
      }
    }

    const enteredUnitCodes = [];
    for (const item of cart) {
      const itemCodes = (item.itemCodes || []).map(code => code.trim()).filter(Boolean);

      // Validation removed to make unit barcodes optional

      for (const code of itemCodes) {
        if (enteredUnitCodes.includes(code)) {
          toast({
            title: "Duplicate Unit Barcode",
            description: `${code} is entered more than once in this bill.`,
            variant: "destructive",
          });
          return;
        }
        enteredUnitCodes.push(code);
      }
    }

    const salePayload = {
      customerName: customerName ? `${customerTitle} ${customerName}` : 'Walk-in Customer',
      customerEmail: customerEmail || null,
      customerPhone: customerPhone || null,
      sendEmailReceipt,
      paymentCash: parseFloat(paymentCash) || 0,
      paymentCard: parseFloat(paymentCard) || 0,
      paymentTransfer: parseFloat(paymentTransfer) || 0,
      paymentKoko: parseFloat(paymentKoko) || 0,
      exchangeValue: exchangeCredit,
      exchangePhoneBrand: exchangePhone.brand.trim() || null,
      exchangePhoneModel: exchangePhone.model.trim() || null,
      exchangePhoneColor: exchangePhone.color.trim() || null,
      exchangePhoneImei: exchangePhone.imei.trim() || null,
      exchangePhoneStorage: exchangePhone.storage.trim() || null,
      cart: cart.map(item => ({
        id: item.id,
        type: item.type,
        quantity: item.quantity,
        sellingPrice: item.sellingPrice,
        discount: parseFloat(item.discount) || 0,
        itemCodes: (item.itemCodes || []).map(code => code.trim()).filter(Boolean)
      }))
    };

    try {
      const newSaleData = await addSale(salePayload);

      // Send Email via local Nodemailer server
      if (salePayload.sendEmailReceipt && salePayload.customerEmail) {
        try {
          // Generate a simple HTML table for the cart items
          let itemsHtml = '<table border="1" cellpadding="5" style="border-collapse: collapse; width: 100%; margin-top: 20px;">';
          itemsHtml += '<tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>';
          cart.forEach(item => {
            const itemTotal = (item.quantity * item.sellingPrice) - (parseFloat(item.discount) * item.quantity);
            itemsHtml += `<tr><td>${item.name}</td><td>${item.quantity}</td><td>LKR ${item.sellingPrice}</td><td>LKR ${itemTotal}</td></tr>`;
          });
          itemsHtml += '</table>';

          const htmlReceipt = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #4f46e5;">UNIVERSE HUB</h2>
              <h3>Receipt for Your Purchase</h3>
              <p>Dear ${salePayload.customerName},</p>
              <p>Thank you for shopping with us! Here are your purchase details:</p>
              ${itemsHtml}
              <h3 style="margin-top: 20px;"><strong>Grand Total: LKR ${newSaleData.total}</strong></h3>
              <p>Date: ${new Date().toLocaleString()}</p>
              <p style="font-size: 12px; color: #888;">For any inquiries or warranty claims, please bring this email or your printed receipt.</p>
            </div>
          `;
          
          const response = await fetch('/api/send-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: salePayload.customerEmail,
              subject: 'Your Receipt - Universe Hub',
              html: htmlReceipt
            })
          });
          
          if (!response.ok) throw new Error('Email server returned ' + response.status);
          
          newSaleData.receipt_emailed_at = new Date().toISOString();
        } catch (e) {
          console.error("Email sending failed:", e);
          newSaleData.receipt_email_error = 'Email failed: ' + e.message;
        }
      }

      toast({
        title: "Sale Recorded",
        description: newSaleData.receipt_emailed_at
          ? `Total: LKR ${newSaleData.total}. Receipt emailed.`
          : `Total: LKR ${newSaleData.total}`,
      });
      if (newSaleData.receipt_email_error) {
        toast({
          title: "Email Not Sent",
          description: newSaleData.receipt_email_error,
          variant: "destructive",
        });
      }
      
      // Output bill according to selected mode
      const saleWithContact = {
        ...newSaleData,
        customer_phone: newSaleData.customer_phone || salePayload.customerPhone || null,
        customer_email: newSaleData.customer_email || salePayload.customerEmail || null,
      };
      if (printerType === 'pdf') {
        downloadSaleBillPdf(saleWithContact, toast);
      } else if (printerType === 'whatsapp') {
        shareSaleBillWhatsApp(saleWithContact, toast);
      } else {
        await handlePrintBill(saleWithContact, printerType);
      }
      
      setCart([]);
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setPaymentCash(0);
      setPaymentCard(0);
      setPaymentTransfer(0);
      setPaymentKoko(0);
      setExchangeValue(0);
      setExchangePhone({ brand: '', model: '', color: '', imei: '', storage: '' });
    } catch (error) {
      toast({ title: "Sale Failed", description: error.message, variant: "destructive" });
    }
  };

  const recentSales = useMemo(() => {
    const sorted = [...(sales || [])].sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
    if (!recentBillSearch) {
      return sorted.slice(0, 10);
    }
    const term = recentBillSearch.toLowerCase();
    return sorted.filter(s =>
      s.id?.toString().includes(term) ||
      s.customer_name?.toLowerCase().includes(term)
    ).slice(0, 25);
  }, [sales, recentBillSearch]);

  // Check if any item in the cart has a warranty
  const cartHasWarrantyItems = cart.some(item => item.warrantyPeriod > 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-white drop-shadow-md">Billing</h1>
          <p className="text-cosmic-titanium mt-1 text-lg">Process sales and print receipts</p>
        </div>
        <div className="text-2xl font-bold text-white">
          Total: LKR {grandTotal.toFixed(2)}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="glass-effect shadow-xl">
            <CardHeader><CardTitle className="text-2xl tracking-wide text-white">Add Items</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleBarcodeScan} className="flex gap-2">
                <Input ref={barcodeInputRef} placeholder="Scan barcode..." />
                <Button type="submit">Add</Button>
              </form>
              <div className="flex items-center gap-2">
                <div className="flex-grow border-t border-white/10"></div><span className="text-xs text-gray-400">OR</span><div className="flex-grow border-t border-white/10"></div>
              </div>
              <Select onValueChange={(val) => {
                  if (!val || val.startsWith('header-')) return;
                  const [type, id] = val.split('-');
                  const item = type === 'product' ? inventory.find(p => p.id == id) : bundles.find(b => b.id == id);
                  addItemToCart(item, type);
              }}>
                <SelectTrigger><SelectValue placeholder="Select an Item or Bundle" /></SelectTrigger>
                <SelectContent>
                    <SelectItem value="header-products" disabled>--- Products ---</SelectItem>
                    {inventory.map(p => <SelectItem key={`prod-${p.id}`} value={`product-${p.id}`}>{p.name}</SelectItem>)}
                    <SelectItem value="header-bundles" disabled>--- Bundles ---</SelectItem>
                    {bundles.map(b => <SelectItem key={`bund-${b.id}`} value={`bundle-${b.id}`}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card className="glass-effect shadow-xl">
            <CardHeader><CardTitle className="text-2xl tracking-wide text-white">Shopping Cart ({cart.length})</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="w-[5%]">#</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Price</TableHead>
                        <TableHead>Qty</TableHead>
                        <TableHead>Discount</TableHead>
                        <TableHead>Total</TableHead>
                        <TableHead></TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                  {cart.map((item, index) => (
                    <TableRow key={item.uniqueCartId}>
                      <TableCell>{index + 1}</TableCell>
                      <TableCell>
                        {item.name} {item.type === 'bundle' && <Badge>Bundle</Badge>}
                        {item.warrantyPeriod > 0 && (
                            <div className="text-xs text-gray-400">
                                {item.warrantyPeriod} Month{item.warrantyPeriod > 1 ? 's' : ''} Warranty
                            </div>
                        )}
                        {(item.productType === 'phone' || item.warrantyPeriod > 0) && (
                          <div className="mt-3 space-y-2">
                            <p className="text-xs font-medium text-gray-300">
                              Sold Unit Barcode / Serial Numbers (Optional)
                            </p>
                            {(item.itemCodes || []).map((code, codeIndex) => (

                              <Input
                                key={`${item.uniqueCartId}-code-${codeIndex}`}
                                value={code}
                                onChange={(e) => updateItemCode(item.uniqueCartId, codeIndex, e.target.value)}
                                placeholder={`Exact unit code #${codeIndex + 1}`}
                                className="h-8 max-w-sm bg-white/10 border-white/20 text-xs text-white"
                              />
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>LKR {item.sellingPrice.toFixed(2)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="outline" onClick={() => updateQuantity(item.uniqueCartId, item.quantity - 1)}><Minus className="w-3 h-3" /></Button>
                          <span>{item.quantity}</span>
                          <Button size="sm" variant="outline" onClick={() => updateQuantity(item.uniqueCartId, item.quantity + 1)}><Plus className="w-3 h-3" /></Button>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Input
                            type="text"
                            value={item.discount}
                            onBlur={(e) => updateItemDiscount(item.uniqueCartId, e.target.value || '0')}
                            onChange={(e) => updateItemDiscount(item.uniqueCartId, e.target.value)}
                            className="w-20 bg-white/10 border-white/20 text-right"
                            placeholder="0.00"
                        />
                      </TableCell>
                      <TableCell>LKR {((item.sellingPrice - (parseFloat(item.discount) || 0)) * item.quantity).toFixed(2)}</TableCell>
                      <TableCell><Button size="sm" variant="destructive" onClick={() => removeFromCart(item.uniqueCartId)}><Trash2 className="w-4 h-4" /></Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="glass-effect shadow-xl">
            <CardHeader><CardTitle className="text-2xl tracking-wide text-white">Payment</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="customer">Customer Name</Label>
                <div className="flex gap-2 mt-1">
                  <Select value={customerTitle} onValueChange={setCustomerTitle}>
                    <SelectTrigger className="w-[100px] bg-white/10 border-white/20 text-white">
                      <SelectValue placeholder="Title" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Mr.">Mr.</SelectItem>
                      <SelectItem value="Mrs.">Mrs.</SelectItem>
                      <SelectItem value="Miss">Miss</SelectItem>
                      <SelectItem value="Rev.">Rev.</SelectItem>
                      <SelectItem value="Dr.">Dr.</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input id="customer" className="flex-1 bg-white/10 border-white/20 text-white" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in Customer" />
                </div>
              </div>
              <div>
                <Label htmlFor="customerEmail">Customer Email</Label>
                <Input id="customerEmail" type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="customer@gmail.com" />
              </div>
              <div>
                <Label htmlFor="customerPhone">Customer Phone</Label>
                <Input id="customerPhone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="07X XXX XXXX" />
              </div>
              <label htmlFor="sendEmailReceipt" className="flex items-center gap-3 text-sm text-gray-200">
                <input
                  id="sendEmailReceipt"
                  type="checkbox"
                  checked={sendEmailReceipt}
                  onChange={(e) => setSendEmailReceipt(e.target.checked)}
                  className="h-4 w-4"
                />
                Send bill to customer email
              </label>
              <div className="rounded-md border border-white/10 bg-white/5 p-4 space-y-3">
                <div className="flex items-center gap-2 text-white">
                  <Smartphone className="h-4 w-4 text-blue-300" />
                  <span className="font-medium">Exchange Phone</span>
                </div>
                <div>
                  <Label htmlFor="exchangeValue">Exchange Value</Label>
                  <Input
                    id="exchangeValue"
                    type="number"
                    min="0"
                    step="0.01"
                    value={exchangeValue}
                    onChange={(e) => setExchangeValue(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="exchangeBrand">Brand</Label>
                    <Input id="exchangeBrand" value={exchangePhone.brand} onChange={(e) => updateExchangePhone('brand', e.target.value)} placeholder="Apple" />
                  </div>
                  <div>
                    <Label htmlFor="exchangeModel">Model</Label>
                    <Input id="exchangeModel" value={exchangePhone.model} onChange={(e) => updateExchangePhone('model', e.target.value)} placeholder="iPhone 13" />
                  </div>
                  <div>
                    <Label htmlFor="exchangeColor">Color</Label>
                    <Input id="exchangeColor" value={exchangePhone.color} onChange={(e) => updateExchangePhone('color', e.target.value)} placeholder="Black" />
                  </div>
                  <div>
                    <Label htmlFor="exchangeStorage">Storage</Label>
                    <Input id="exchangeStorage" value={exchangePhone.storage} onChange={(e) => updateExchangePhone('storage', e.target.value)} placeholder="128GB" />
                  </div>
                </div>
                <div>
                  <Label htmlFor="exchangeImei">IMEI</Label>
                  <Input id="exchangeImei" value={exchangePhone.imei} onChange={(e) => updateExchangePhone('imei', e.target.value)} placeholder="Exchange phone IMEI" />
                </div>
              </div>
              <div>
                <Label>Payments</Label>
                <div className="grid grid-cols-2 gap-4 mt-2">
                  <div>
                    <Label htmlFor="paymentCash" className="text-xs text-gray-400">Cash</Label>
                    <Input id="paymentCash" type="number" min="0" value={paymentCash} onChange={(e) => setPaymentCash(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="paymentCard" className="text-xs text-gray-400">Card</Label>
                    <Input id="paymentCard" type="number" min="0" value={paymentCard} onChange={(e) => setPaymentCard(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="paymentTransfer" className="text-xs text-gray-400">Transfer</Label>
                    <Input id="paymentTransfer" type="number" min="0" value={paymentTransfer} onChange={(e) => setPaymentTransfer(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="paymentKoko" className="text-xs text-gray-400">Koko</Label>
                    <Input id="paymentKoko" type="number" min="0" value={paymentKoko} onChange={(e) => setPaymentKoko(e.target.value)} />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-effect shadow-xl">
            <CardHeader><CardTitle className="text-2xl tracking-wide text-white">Order Summary</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div className="flex justify-between text-white">
                    <span>Subtotal</span>
                    <span>LKR {subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-white">
                    <span>Total Discount</span>
                    <span>LKR {totalDiscount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-white">
                    <span>Exchange Device</span>
                    <span>- LKR {exchangeCredit.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-white font-bold text-lg border-t border-white/20 pt-2">
                    <span>Grand Total</span>
                    <span>LKR {grandTotal.toFixed(2)}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4">
                <Button 
                    onClick={() => processSale('thermal')} 
                    className={`liquid-button w-full text-base py-6 rounded-2xl transition-all ${!cartHasWarrantyItems ? 'bg-gradient-to-r from-cosmic-success to-emerald-500 hover:from-emerald-400 hover:to-emerald-600 shadow-[0_0_15px_rgba(52,199,89,0.4)] text-white' : 'bg-white/10 hover:bg-white/20 text-gray-300'}`} 
                    disabled={cart.length === 0}
                >
                    <Receipt className="w-5 h-5 mr-2" />
                    Normal Bill
                </Button>
                <Button 
                    onClick={() => processSale('epson')} 
                    className={`liquid-button w-full text-base py-6 rounded-2xl transition-all ${cartHasWarrantyItems ? 'bg-gradient-to-r from-cosmic-blue to-purple-500 hover:from-blue-400 hover:to-purple-400 shadow-[0_0_15px_rgba(123,97,255,0.4)] text-white' : 'bg-white/10 hover:bg-white/20 text-gray-300'}`} 
                    disabled={cart.length === 0}
                >
                    <Printer className="w-5 h-5 mr-2" />
                    Warranty Bill
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-2">
                <Button
                    onClick={() => processSale('pdf')}
                    variant="outline"
                    className="w-full py-5 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 border border-amber-400/30 transition-all"
                    disabled={cart.length === 0}
                >
                    <FileDown className="w-4 h-4 mr-2" />
                    PDF Bill
                </Button>
                <Button
                    onClick={() => processSale('whatsapp')}
                    variant="outline"
                    className="w-full py-5 rounded-xl bg-green-500/20 hover:bg-green-500/35 text-green-300 border border-green-400/35 transition-all"
                    disabled={cart.length === 0}
                >
                    <MessageCircle className="w-4 h-4 mr-2" />
                    WhatsApp PDF
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* --- Bill History Section --- */}
          <Card className="glass-effect shadow-xl">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center text-xl tracking-wide text-white">
                  <History className="w-5 h-5 mr-2 text-cosmic-blue" />Recent Bills
                </CardTitle>
                <span className="text-xs text-gray-400">Total: {sales.length}</span>
              </div>
              <div className="relative mt-2">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
                <Input
                  placeholder="Search invoice # or customer name..."
                  value={recentBillSearch}
                  onChange={(e) => setRecentBillSearch(e.target.value)}
                  className="h-8 pl-8 text-xs bg-white/10 border-white/20 text-white placeholder:text-gray-400 rounded-lg focus:border-cyan-400"
                />
              </div>
            </CardHeader>
            <CardContent>
              {recentSales.length > 0 ? (
                <div className="max-h-[440px] overflow-y-auto space-y-2 pr-1">
                  <ul className="space-y-2">
                    {recentSales.map(sale => (
                      <li key={sale.id} className="flex flex-col gap-2 p-3 bg-white/5 rounded-xl border border-white/5 hover:border-white/15 transition-colors">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-white text-sm">Invoice #{sale.id}</p>
                              {sale.isRepair && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-cyan-300 border border-blue-500/30">
                                  Repair
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-300 mt-0.5">{sale.customer_name}</p>
                          </div>
                          <p className="font-bold text-cyan-300 text-sm">LKR {parseFloat(sale.total).toFixed(2)}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5 justify-end mt-1 pt-1.5 border-t border-white/5">
                          <Button size="sm" variant="secondary" className="text-xs h-7 px-2 bg-emerald-600/30 text-emerald-300 hover:bg-emerald-600 hover:text-white border border-emerald-500/30" onClick={() => handlePrintBill(sale, 'thermal')}>
                            <Receipt className="w-3 h-3 mr-1" /> Thermal
                          </Button>
                          <Button size="sm" variant="secondary" className="text-xs h-7 px-2 bg-cosmic-blue/20 text-blue-300 hover:bg-cosmic-blue/50 hover:text-white border border-blue-500/30" onClick={() => handlePrintBill(sale, 'epson')}>
                            <Printer className="w-3 h-3 mr-1" /> Warranty (EPSON)
                          </Button>
                          <Button size="sm" variant="secondary" className="text-xs h-7 px-2 bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-black border border-amber-500/30" onClick={() => downloadSaleBillPdf(sale, toast)} title="Download PDF Invoice">
                            <FileDown className="w-3 h-3 mr-1" /> PDF
                          </Button>
                          <Button size="sm" variant="secondary" className="text-xs h-7 px-2 bg-green-600/25 text-green-300 hover:bg-green-600 hover:text-white border border-green-500/35" onClick={() => shareSaleBillWhatsApp(sale, toast)} title="Download PDF & Open WhatsApp">
                            <MessageCircle className="w-3 h-3 mr-1" /> WhatsApp
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-gray-400 text-center py-4">No recent sales found.</p>
              )}
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
