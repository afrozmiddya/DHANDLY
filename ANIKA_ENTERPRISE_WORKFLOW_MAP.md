# Anika Enterprise — End-to-End Workflow & Relationship Map

## 1. Core Entity Relationships

```text
Customer (Name, Contact, Address, Opening Balance)
   │
   ├──► Invoice (/invoice/create)
   │       ├── Line Items ──► Product (Rate, Disc%, Stock Qty deducted)
   │       ├── Uses Customer Advance (`Advance Used`)
   │       ├── Records Immediate Payment (`Paid`)
   │       └── Posts Debit + Balance to Customer Ledger (`/customers/:id`)
   │
   ├──► Payment (/payments — Payment Mode)
   │       ├── Optional link to specific `Invoice No.`
   │       ├── Payment Mode: `Cash` or `UPI` + `Reference ID`
   │       └── Credits Customer Ledger (reduces `Due` / increases `Advance`)
   │
   └──► Product Return (/payments — Return Mode)
           ├── Optional link to `Invoice No.`
           ├── Line Items (`Product Name` + `Quantity`) priced from invoice
           └── Credits Customer `Advance` balance
```

---

## 2. Inventory & Expense Workflow

```text
Product (/products)
   ├── Stock Decrement: Invoice creation (`/invoice/create`)
   ├── Stock Increment: `Add Stock` field inside Product Edit Modal (`/products`)
   └── Low-Stock Alert: Triggered when `Stock Qty <= Low Stock Alert` (shown on `/dashboard`)

Inventory Purchase (Expense)
   └── Recorded in `/expenses` under Category = `Inventory Purchase` + `Vendor/ Supplier`
       (Note: Expense entry does NOT automatically increment product stock; stock is updated separately in `/products`.)
```

---

## 3. Invoice-to-Preview & Reporting Flow

```text
/invoice/create ("Generate Invoice")
   │
   ├──► Customer Detail (`/customers/:id` -> Invoices tab -> "View")
   │       └──► `/invoice/preview` (A4 Tabular Layout -> `window.print()`)
   │
   └──► Reports (`/reports` -> Invoice Summary -> `👁️` or `📥`)
           └──► `/Invoice/Preview` (Thermal Receipt Layout -> `window.print()`)
```

---

## 4. Key Architectural Differences vs. Generic ERPs

1. **No Separate Orders Stage:** Sales go straight from `/invoice/create` to finalized invoice, stock deduction, and customer ledger posting.
2. **Opening Balance & Advance-First Khata:** Customers can hold both `Due` and `Advance` balances, initialized via `/customers/opening-balance` (negative values = Advance) and consumed during invoice creation (`Advance Used`) or credited via product returns (`Advance` mode).
3. **No Supplier Ledger:** Suppliers exist only as a text field (`Vendor/ Supplier`) on `/expenses` (`Inventory Purchase`).
