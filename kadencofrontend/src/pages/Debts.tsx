import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Edit2, Save, X } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { toast } from "sonner";

type Payment = { id: string; amount: number; date: string };
type DebtorItem = { id: string; description: string; quantity: number; unit_price: number; labour?: number; total: number; date_taken: string; payments: Payment[] };
type DebtLineForm = { id: string; product: string; customProduct: string; quantity: string; unitPrice: string; labour: string };
type DebtForm = { debtorId: string; name: string; phone: string; items: DebtLineForm[] };
const PRODUCTS = ["RED G.NUTS", "WHITE G.NUTS", "Other"];
type Debtor = { id: string; name: string; phone: string; items: DebtorItem[] };

const createDebtLine = (): DebtLineForm => ({
  id: `${Date.now()}-${Math.random()}`,
  product: "",
  customProduct: "",
  quantity: "",
  unitPrice: "",
  labour: "",
});

const createDebtForm = (): DebtForm => ({
  debtorId: "",
  name: "",
  phone: "",
  items: [createDebtLine()],
});

const getDebtLineTotal = (item: DebtLineForm) =>
  (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) + (Number(item.labour) || 0);

const DebtorsPage = () => {
  const [debtors, setDebtors] = useState<Debtor[]>([]);
  const [openAdd, setOpenAdd] = useState(false);
  const [openPayment, setOpenPayment] = useState(false);
  const [openDetails, setOpenDetails] = useState<Debtor | null>(null);
  const [form, setForm] = useState<DebtForm>(createDebtForm);
  const [searchQuery, setSearchQuery] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [selectedDebtor, setSelectedDebtor] = useState<Debtor | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  
  // Edit State
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ quantity: "", unitPrice: "", labour: "" });

  const [editingPayment, setEditingPayment] = useState<string | null>(null);
  const [editPaymentAmount, setEditPaymentAmount] = useState("");

  // --- Fetch debtors from API
  const fetchDebtors = async () => {
    try {
      const data = await fetchApi("/debtors/");
      setDebtors(data.debtors || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => { fetchDebtors(); }, []);

  // --- Add debtor / debt ---
  const updateDebtLine = (id: string, field: keyof Omit<DebtLineForm, "id">, value: string) => {
    setForm(current => ({
      ...current,
      items: current.items.map(item => item.id === id ? { ...item, [field]: value } : item),
    }));
  };

  const handleAddDebtor = async () => {
    const items = form.items.map(item => ({
      description: item.product === "Other" ? item.customProduct.trim() : item.product,
      quantity: Number(item.quantity),
      unit_price: Number(item.unitPrice),
      labour: Number(item.labour) || 0,
    }));
    const hasInvalidItem = items.some(item =>
      !item.description ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      !Number.isFinite(item.unit_price) ||
      item.unit_price <= 0 ||
      !Number.isFinite(item.labour) ||
      item.labour < 0
    );

    if (!form.debtorId) {
      toast.error("Search for an existing client or choose Add new client.");
      return;
    }
    if (form.debtorId === "new" && !form.name.trim()) {
      toast.error("Enter a customer name or select an existing customer.");
      return;
    }
    if (form.debtorId !== "new" && !debtors.some(debtor => String(debtor.id) === form.debtorId)) {
      toast.error("Select a valid customer.");
      return;
    }
    if (hasInvalidItem) {
      toast.error("Enter a product, whole-number quantity, positive unit price, and valid labour cost for every item.");
      return;
    }

    try {
      const data = await fetchApi("/debtors/add/", {
        method: "POST",
        body: JSON.stringify({
          ...(form.debtorId === "new"
            ? { name: form.name.trim(), phone: form.phone.trim() }
            : { debtor_id: form.debtorId }),
          items,
        }),
      });

      if (data?.status !== "success") {
        throw new Error("The server did not confirm the debt was recorded.");
      }

      const total = items.reduce((sum, item) => sum + item.quantity * item.unit_price + item.labour, 0);
      setForm(createDebtForm());
      setOpenAdd(false);
      await fetchDebtors();
      toast.success(`Debt recorded. Total: UGX ${total.toLocaleString()}`);
    } catch (error) {
      console.error(error);
      toast.error("Could not record the debt. Please try again.");
    }
  };

  // --- Record Payment ---
  const handlePayment = () => {
    if (!selectedDebtor || !paymentAmount) return;
    const amt = parseFloat(paymentAmount);
    if (amt <= 0 || isNaN(amt)) return alert("Enter a valid positive payment amount");
    if (amt > calculateRemaining(selectedDebtor)) {
      return alert("Payment cannot exceed the customer's outstanding balance.");
    }

    fetchApi("/debtors/record-payment/", {
      method: "POST",
      body: JSON.stringify({ debtor_id: selectedDebtor.id, amount: amt }),
    })
      .then(data => {
        if (data.status === "success") {
          setPaymentAmount("");
          setSelectedDebtor(null);
          setOpenPayment(false);
          fetchDebtors();
        } else alert("Error paying debt");
      })
      .catch(err => alert("Error paying debt: " + err));
  };

  // --- Edit & Delete Item ---
  const handleDeleteItem = async (itemId: string) => {
    if (!window.confirm("Are you sure you want to delete this debt item?")) return;
    try {
      const res = await fetchApi(`/debtors/item/${itemId}/delete/`, { method: "DELETE" });
      if (res?.status === "success") {
        toast.success("Debt item deleted successfully");
        fetchDebtors();
        setOpenDetails(null); 
      }
    } catch (err) {
      toast.error("Error deleting item");
    }
  };

  const handleSaveEdit = async (itemId: string) => {
    const qty = parseFloat(editForm.quantity);
    const unit = parseFloat(editForm.unitPrice);
    const labour = parseFloat(editForm.labour || "0");
    
    if (isNaN(qty) || isNaN(unit) || qty <= 0 || unit <= 0 || labour < 0) {
      toast.error("Valid positive numbers required for Quantity and Unit Price.");
      return;
    }

    try {
      const res = await fetchApi(`/debtors/item/${itemId}/edit/`, {
        method: "PUT",
        body: JSON.stringify({ quantity: qty, unit_price: unit, labour: labour })
      });
      if (res?.status === "success") {
        toast.success("Debt item updated successfully");
        setEditingItem(null);
        fetchDebtors();
        setOpenDetails(null);
      }
    } catch (err) {
      toast.error("Error updating item");
    }
  };

  const startEditing = (item: DebtorItem) => {
    setEditingItem(item.id);
    setEditForm({
      quantity: Number(item.quantity).toString(),
      unitPrice: Number(item.unit_price).toString(),
      labour: item.labour ? Number(item.labour).toString() : "0"
    });
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!window.confirm("Are you sure you want to delete this payment?")) return;
    try {
      const res = await fetchApi(`/debtors/payment/${paymentId}/delete/`, { method: "DELETE" });
      if (res?.status === "success") {
        toast.success("Payment deleted successfully");
        fetchDebtors();
        setOpenDetails(null);
      }
    } catch (err) {
      toast.error("Error deleting payment");
    }
  };

  const handleSaveEditPayment = async (paymentId: string) => {
    const amt = parseFloat(editPaymentAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Valid positive number required for Payment Amount.");
      return;
    }

    try {
      const res = await fetchApi(`/debtors/payment/${paymentId}/edit/`, {
        method: "PUT",
        body: JSON.stringify({ amount: amt })
      });
      if (res?.status === "success") {
        toast.success("Payment updated successfully");
        setEditingPayment(null);
        fetchDebtors();
        setOpenDetails(null);
      }
    } catch (err) {
      toast.error("Error updating payment");
    }
  };

  const startEditingPayment = (payment: Payment) => {
    setEditingPayment(payment.id);
    setEditPaymentAmount(Number(payment.amount).toString());
  };

  const calculateRemaining = (debtor: Debtor) =>
    debtor.items.reduce((sum, item) => sum + (Number(item.total) - item.payments.reduce((pSum, p) => pSum + Number(p.amount), 0)), 0);

  const filteredDebtors = debtors.filter(d =>
    d.name.toLowerCase().includes(searchQuery.toLowerCase()) || d.phone.includes(searchQuery)
  );
  const matchingClients = useMemo(() => {
    const query = clientSearch.trim().toLocaleLowerCase();
    if (!query) return [];
    return debtors.filter(debtor =>
      debtor.name.toLocaleLowerCase().includes(query) || debtor.phone.toLocaleLowerCase().includes(query)
    ).slice(0, 8);
  }, [clientSearch, debtors]);

  const totalOutstandingDebt = debtors.reduce((acc, d) => acc + calculateRemaining(d), 0);
  const activeDebtorsCount = debtors.filter(d => calculateRemaining(d) > 0).length;
  const draftDebtTotal = form.items.reduce((sum, item) => sum + getDebtLineTotal(item), 0);

  const handleAddDialogChange = (open: boolean) => {
    setOpenAdd(open);
    if (!open) {
      setForm(createDebtForm());
      setClientSearch("");
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold">Debtors / Credit Management</h1>
          <p className="text-muted-foreground text-sm mt-1">Track customers on credit and manage payments</p>
        </div>

        <div className="flex gap-2">
          <Dialog open={openAdd} onOpenChange={handleAddDialogChange}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" /> Record Debt</Button></DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Record Debt</DialogTitle></DialogHeader>
              <div className="space-y-3 mt-2">
                {form.debtorId && form.debtorId !== "new" ? (
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <p className="text-sm">
                      Adding debt for <span className="font-medium">{form.name}</span>
                      {form.phone ? ` (${form.phone})` : ""}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setForm(current => ({ ...current, debtorId: "", name: "", phone: "" }));
                        setClientSearch("");
                      }}
                    >
                      Change client
                    </Button>
                  </div>
                ) : form.debtorId === "new" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input placeholder="Customer Name" value={form.name} onChange={e => setForm(current => ({ ...current, name: e.target.value }))} />
                    <Input placeholder="Phone Number" value={form.phone} onChange={e => setForm(current => ({ ...current, phone: e.target.value }))} />
                    <Button
                      type="button"
                      variant="ghost"
                      className="sm:col-span-2"
                      onClick={() => setForm(current => ({ ...current, debtorId: "", name: "", phone: "" }))}
                    >
                      Search existing clients instead
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Input
                      placeholder="Search existing client by name or phone"
                      value={clientSearch}
                      onChange={e => setClientSearch(e.target.value)}
                    />
                    {clientSearch.trim() ? (
                      <div className="max-h-40 overflow-y-auto rounded-md border p-1">
                        {matchingClients.length > 0 ? matchingClients.map(debtor => (
                          <Button
                            key={debtor.id}
                            type="button"
                            variant="ghost"
                            className="w-full justify-start"
                            onClick={() => {
                              setForm(current => ({
                                ...current,
                                debtorId: String(debtor.id),
                                name: debtor.name,
                                phone: debtor.phone,
                              }));
                              setClientSearch("");
                            }}
                          >
                            {debtor.name}{debtor.phone ? ` - ${debtor.phone}` : ""}
                          </Button>
                        )) : (
                          <p className="px-3 py-2 text-sm text-muted-foreground">No matching clients found.</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">Search by client name or phone, or add a new client.</p>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setForm(current => ({ ...current, debtorId: "new" }));
                        setClientSearch("");
                      }}
                    >
                      <Plus className="mr-1 h-4 w-4" /> Add new client
                    </Button>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <h3 className="font-medium">Debt items</h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setForm(current => ({ ...current, items: [...current.items, createDebtLine()] }))}
                  >
                    <Plus className="h-4 w-4 mr-1" /> Add item
                  </Button>
                </div>

                {form.items.map((item, index) => (
                  <div key={item.id} className="space-y-3 rounded-md border p-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">Item {index + 1}</p>
                      {form.items.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setForm(current => ({
                            ...current,
                            items: current.items.filter(line => line.id !== item.id),
                          }))}
                        >
                          <Trash2 className="h-4 w-4 mr-1" /> Remove
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Select
                        value={item.product}
                        onValueChange={value => {
                          updateDebtLine(item.id, "product", value);
                          updateDebtLine(item.id, "customProduct", "");
                        }}
                      >
                        <SelectTrigger><SelectValue placeholder="Select product" /></SelectTrigger>
                        <SelectContent>
                          {PRODUCTS.map(product => <SelectItem key={product} value={product}>{product}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {item.product === "Other" && (
                        <Input
                          placeholder="Item description"
                          value={item.customProduct}
                          onChange={e => updateDebtLine(item.id, "customProduct", e.target.value)}
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        placeholder="Quantity (KGs)"
                        type="number"
                        min={1}
                        step={1}
                        value={item.quantity}
                        onChange={e => updateDebtLine(item.id, "quantity", e.target.value)}
                      />
                      <Input
                        placeholder="Unit Price (UGX)"
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={item.unitPrice}
                        onChange={e => updateDebtLine(item.id, "unitPrice", e.target.value)}
                      />
                      <Input
                        placeholder="Labour (optional)"
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.labour}
                        onChange={e => updateDebtLine(item.id, "labour", e.target.value)}
                      />
                    </div>

                    <p className="text-right text-sm text-muted-foreground">
                      Item total: UGX {getDebtLineTotal(item).toLocaleString("en-US", { maximumFractionDigits: 2 })}
                    </p>
                  </div>
                ))}

                <div className="flex items-center justify-between rounded-md bg-muted/50 p-3 font-semibold">
                  <span>Total debt</span>
                  <span>UGX {draftDebtTotal.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span>
                </div>

                <Button className="w-full" onClick={handleAddDebtor}>Record Debt</Button>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={openPayment} onOpenChange={setOpenPayment}>
            <DialogTrigger asChild><Button>Record Payment</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Record Payment</DialogTitle></DialogHeader>
              <div className="space-y-3 mt-2">
                <Input placeholder="Search Customer" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                <div className="max-h-40 overflow-y-auto border p-2 rounded space-y-1">
                  {filteredDebtors.map(d => (
                    <Button key={d.id} variant="outline" onClick={() => setSelectedDebtor(d)}>
                      {d.name} — Remaining: UGX {calculateRemaining(d).toLocaleString()}
                    </Button>
                  ))}
                </div>
                {selectedDebtor && (
                  <div className="space-y-2">
                    <p>Paying: <b>{selectedDebtor.name}</b></p>
                    <p>Remaining Balance: UGX {calculateRemaining(selectedDebtor).toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">Payments apply to the oldest outstanding items first.</p>
                    <Input placeholder="Payment Amount" type="number" min={0} value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} />
                    <Button className="w-full" onClick={handlePayment}>Submit Payment</Button>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card className="bg-primary/5 hover:bg-primary/10 transition-colors border-primary/20">
          <CardContent className="p-6">
            <div className="flex items-center space-x-2">
              <p className="text-sm font-medium text-primary">Total Outstanding Debt</p>
            </div>
            <div className="flex items-center space-x-2 mt-2">
              <h2 className="text-3xl font-bold tracking-tight">UGX {totalOutstandingDebt.toLocaleString()}</h2>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-primary/5 hover:bg-primary/10 transition-colors border-primary/20">
          <CardContent className="p-6">
             <div className="flex items-center space-x-2">
              <p className="text-sm font-medium text-primary">Active Clients with Debts</p>
            </div>
            <div className="flex items-center space-x-2 mt-2">
              <h2 className="text-3xl font-bold tracking-tight">{activeDebtorsCount}</h2>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <CardTitle>Debtors List</CardTitle>
          <Input placeholder="Search by Name or Phone" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="max-w-xs" />
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left font-medium py-2 text-muted-foreground">Name</th>
                  <th className="text-left font-medium py-2 text-muted-foreground">Phone</th>
                  <th className="text-right font-medium py-2 text-muted-foreground">Total Debt (UGX)</th>
                  <th className="text-center font-medium py-2 text-muted-foreground">Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredDebtors.map(d => (
                  <tr key={d.id} className="border-b border-border/50">
                    <td className="py-2.5">{d.name}</td>
                    <td className="py-2.5">{d.phone}</td>
                    <td className="font-semibold text-right py-2.5">UGX {calculateRemaining(d).toLocaleString()}</td>
                    <td className="text-center py-2.5"><Button variant="outline" size="sm" onClick={() => setOpenDetails(d)}>View Details</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Details Dialog */}
      <Dialog open={openDetails !== null} onOpenChange={(open) => !open && setOpenDetails(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Debt Details for {openDetails?.name}</DialogTitle>
          </DialogHeader>
          {openDetails && openDetails.items.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border bg-muted/20 p-3 text-sm">
              <div>
                <p className="text-muted-foreground">Combined debt</p>
                <p className="font-semibold">UGX {openDetails.items.reduce((sum, item) => sum + Number(item.total), 0).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Paid</p>
                <p className="font-semibold">UGX {openDetails.items.reduce((sum, item) => sum + item.payments.reduce((paid, payment) => paid + Number(payment.amount), 0), 0).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Outstanding</p>
                <p className="font-semibold">UGX {calculateRemaining(openDetails).toLocaleString()}</p>
              </div>
            </div>
          )}
          {openDetails && openDetails.items.length === 0 ? (
            <p className="text-sm text-muted-foreground mt-4">No debt records found.</p>
          ) : (
            <div className="space-y-6 mt-4">
              {openDetails?.items.map((item) => {
                const itemTotal = Number(item.total);
                const itemPaid = item.payments.reduce((sum, p) => sum + Number(p.amount), 0);
                const itemRemaining = itemTotal - itemPaid;
                return (
                  <div key={item.id} className="border rounded-lg p-4 space-y-3 bg-muted/20">
                    <div className="flex justify-between items-start">
                      {editingItem === item.id ? (
                        <div className="flex-1 mr-4 space-y-2">
                          <h4 className="font-semibold text-base">{item.description} (Editing)</h4>
                          <div className="flex gap-2">
                            <Input type="number" placeholder="Qty" value={editForm.quantity} onChange={e => setEditForm({...editForm, quantity: e.target.value})} className="h-8 text-xs" />
                            <Input type="number" placeholder="Unit Price" value={editForm.unitPrice} onChange={e => setEditForm({...editForm, unitPrice: e.target.value})} className="h-8 text-xs" />
                            <Input type="number" placeholder="Labour" value={editForm.labour} onChange={e => setEditForm({...editForm, labour: e.target.value})} className="h-8 text-xs" />
                          </div>
                          <div className="flex gap-2 mt-2">
                            <Button size="sm" onClick={() => handleSaveEdit(item.id)}><Save className="h-3 w-3 mr-1"/> Save</Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditingItem(null)}><X className="h-3 w-3 mr-1"/> Cancel</Button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <h4 className="font-semibold text-base flex items-center gap-2">
                            {item.description}
                            <div className="flex gap-1 ml-2">
                              <button onClick={() => startEditing(item)} className="text-muted-foreground hover:text-primary transition-colors"><Edit2 className="h-4 w-4" /></button>
                              <button onClick={() => handleDeleteItem(item.id)} className="text-muted-foreground hover:text-destructive transition-colors"><Trash2 className="h-4 w-4" /></button>
                            </div>
                          </h4>
                          <p className="text-xs text-muted-foreground">{item.date_taken} • Qty: {item.quantity} • Unit: UGX {Number(item.unit_price).toLocaleString()}{item.labour ? ` • Labour: UGX ${Number(item.labour).toLocaleString()}` : ""}</p>
                        </div>
                      )}
                      
                      {editingItem !== item.id && (
                        <div className="text-right">
                          <div className="text-sm font-semibold">Total: UGX {itemTotal.toLocaleString()}</div>
                          <div className={`text-xs font-bold ${itemRemaining === 0 ? 'text-success' : 'text-destructive'}`}>
                            Remaining: UGX {itemRemaining.toLocaleString()}
                          </div>
                        </div>
                      )}
                    </div>
                    {item.payments.length > 0 && (
                      <div className="bg-background rounded p-2 border text-sm mt-2">
                        <p className="font-medium mb-1 text-xs text-muted-foreground uppercase tracking-wider">Payment History:</p>
                        <div className="space-y-1">
                          {item.payments.map((p, i) => (
                            <div key={i} className="flex justify-between items-center text-xs border-b last:border-0 pb-1 last:pb-0">
                              {editingPayment === p.id ? (
                                <div className="flex w-full gap-2 mt-1 mb-1 items-center">
                                  <Input type="number" value={editPaymentAmount} onChange={e => setEditPaymentAmount(e.target.value)} className="h-6 text-xs w-24" />
                                  <Button size="sm" variant="ghost" className="h-6 px-2 py-0" onClick={() => handleSaveEditPayment(p.id)}><Save className="h-3 w-3"/></Button>
                                  <Button size="sm" variant="ghost" className="h-6 px-2 py-0 text-destructive" onClick={() => setEditingPayment(null)}><X className="h-3 w-3"/></Button>
                                </div>
                              ) : (
                                <>
                                  <span className="flex-1">{p.date}</span>
                                  <span className="text-success font-medium mr-4">+UGX {Number(p.amount).toLocaleString()}</span>
                                  <div className="flex gap-1">
                                    <button onClick={() => startEditingPayment(p)} className="text-muted-foreground hover:text-primary transition-colors"><Edit2 className="h-3 w-3" /></button>
                                    <button onClick={() => handleDeletePayment(p.id)} className="text-muted-foreground hover:text-destructive transition-colors"><Trash2 className="h-3 w-3" /></button>
                                  </div>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DebtorsPage;
