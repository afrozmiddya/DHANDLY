export type SupportedLanguage = "en" | "bn" | "hi";

export const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  en: "English",
  bn: "বাংলা (Bengali)",
  hi: "हिन्दी (Hindi)",
};

export interface TranslationDictionary {
  nav: {
    overview: string;
    assistant: string;
    customers: string;
    dailyOps: string;
    orders: string;
    payments: string;
    invoices: string;
    products: string;
    inventory: string;
    returns: string;
    suppliers: string;
    expenses: string;
    reports: string;
    settings: string;
    logout: string;
  };
  common: {
    loading: string;
    save: string;
    cancel: string;
    confirm: string;
    search: string;
    noData: string;
    errorGeneric: string;
    language: string;
    selectLanguage: string;
  };
  dashboard: {
    todaysSales: string;
    todaysCollections: string;
    totalOutstanding: string;
    pendingDeliveries: string;
    lowStock: string;
    customersWithDues: string;
    ordersTodaySuffix: string;
    customersPendingSuffix: string;
    scheduledDispatches: string;
    needsRestocking: string;
    paymentsToCollect: string;
    viewAll: string;
    noPendingCollections: string;
    lowStockAlerts: string;
    allWellStocked: string;
    recentActivity: string;
    modeLabel: string;
    modeSupabase: string;
    modeDemo: string;
    tagline: string;
    active: string;
    noKey: string;
  };
  assistant: {
    title: string;
    subtitle: string;
    placeholder: string;
    send: string;
    newSession: string;
    confirmAction: string;
    memoryActive: string;
    thinking: string;
    emptyTitle: string;
    emptyDesc: string;
    previewPdf: string;
    hidePreview: string;
    openPdf: string;
    downloadPdf: string;
    sendWhatsapp: string;
    whatsappPlaceholder: string;
    saveAndSend: string;
    loadingPreview: string;
    previewError: string;
  };
  settings: {
    title: string;
    languageTitle: string;
    languageDescription: string;
    savedNotice: string;
  };
  modules: {
    customer: string;
    billed: string;
    paid: string;
    outstanding: string;
    advance: string;
    action: string;
    profile: string;
    remind: string;
    product: string;
    unit: string;
    status: string;
    restock: string;
    lowStock: string;
    inStock: string;
    order: string;
    items: string;
    source: string;
    delivery: string;
    total: string;
    cancelled: string;
    pending: string;
    scheduled: string;
    delivered: string;
    pickup: string;
    manual: string;
    chat: string;
    repeat: string;
    balance: string;
    invoice: string;
    cash: string;
    bankTransfer: string;
    card: string;
    method: string;
    notes: string;
    amount: string;
    type: string;
    delta: string;
    balanceAfter: string;
    date: string;
    category: string;
    description: string;
    noDeliveries: string;
    accountsSettled: string;
    draftedPaymentReminders: string;
    noPhoneOnFile: string;
    searchCustomers: string;
    openingStock: string;
    productsDescription: string;
    ordersDescription: string;
    dailyDescription: string;
    customersDescription: string;
    switchConversation: string;
    retryWithSameId: string;
    session: string;
    shop: string;
    unavailable: string;
    scoped: string;
    memorySaved: string;
    memoryCorrected: string;
    addCustomer: string;
    customerName: string;
    phone: string;
    address: string;
    addProduct: string;
    productName: string;
    price: string;
    stock: string;
    createOrder: string;
    recordPayment: string;
    recordExpense: string;
    downloadPdf: string;
    ledgerTitle: string;
    invoicesTitle: string;
    returnsTitle: string;
    suppliersTitle: string;
    dailyDeliveries: string;
    dailyCollections: string;
    customersTitle: string;
    productsTitle: string;
    ordersTitle: string;
    paymentsTitle: string;
    inventoryTitle: string;
    expensesTitle: string;
    dailyOpsTitle: string;
    reportsTitle: string;
  };
  landing: {
    whyDhandly: string;
    features: string;
    howItWorks: string;
    preview: string;
    faq: string;
    signIn: string;
    openWorkspace: string;
    signInOrOpen: string;
    heroBadge: string;
    heroTitleLead: string;
    heroTitleAccent: string;
    heroSubtitle: string;
    heroCtaPrimary: string;
    heroCtaSecondary: string;
    trustLedger: string;
    trustMemory: string;
    liveActionEngine: string;
    problemHeading: string;
    problemSubheading: string;
    featuresHeading: string;
    featuresSubheading: string;
    howHeading: string;
    howSubheading: string;
    previewHeading: string;
    previewSubheading: string;
    launchWorkspace: string;
    benefitsHeading: string;
    faqHeading: string;
    ctaHeading: string;
    ctaSubheading: string;
    ctaButton: string;
    footerTagline: string;
    contactLabel: string;
    problems: Array<{ title: string; desc: string }>;
    featureCards: Array<{ title: string; desc: string }>;
    steps: Array<{ step: string; title: string; desc: string }>;
    benefits: Array<{ title: string; points: string[] }>;
    faqs: Array<{ q: string; a: string }>;
  };
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  en: {
    nav: {
      overview: "Overview",
      assistant: "AI Assistant",
      customers: "Customers",
      dailyOps: "Daily Ops",
      orders: "Orders",
      payments: "Payments",
      invoices: "Invoices",
      products: "Products",
      inventory: "Inventory",
      returns: "Returns",
      suppliers: "Suppliers & Purchases",
      expenses: "Expenses",
      reports: "Reports",
      settings: "Settings",
      logout: "Sign Out",
    },
    common: {
      loading: "Loading...",
      save: "Save",
      cancel: "Cancel",
      confirm: "Confirm",
      search: "Search...",
      noData: "No records found.",
      errorGeneric: "Something went wrong. Please try again.",
      language: "Language",
      selectLanguage: "Preferred Language",
    },
    dashboard: {
      todaysSales: "Today's Sales",
      todaysCollections: "Today's Collections",
      totalOutstanding: "Outstanding Dues",
      pendingDeliveries: "Today's Deliveries",
      lowStock: "Low-Stock Alerts",
      customersWithDues: "Customers with Dues",
      ordersTodaySuffix: "order(s) today",
      customersPendingSuffix: "customer(s) pending",
      scheduledDispatches: "Scheduled dispatches",
      needsRestocking: "Needs restocking",
      paymentsToCollect: "Payments to Collect",
      viewAll: "View all",
      noPendingCollections: "No pending collections.",
      lowStockAlerts: "Low-Stock Alerts",
      allWellStocked: "All products well stocked.",
      recentActivity: "Recent Activity",
      modeLabel: "Mode",
      modeSupabase: "Supabase Live",
      modeDemo: "Local Synthetic Demo",
      tagline: "Tell it what happened. It handles the business.",
      active: "Active",
      noKey: "No Key",
    },
    assistant: {
      title: "DHANDLY AI Business Assistant",
      subtitle: "Tell it what happened. It executes orders, invoices, khata & stock.",
      placeholder: "Tell DHANDLY what happened (e.g., 'Give Priya 5 kg rice')...",
      send: "Send",
      newSession: "New Session",
      confirmAction: "Confirm Action",
      memoryActive: "Geniffy Memory Active",
      thinking: "Thinking...",
      emptyTitle: "Tell it what happened. It handles the business.",
      emptyDesc:
        "Try recording an order, logging a payment, checking pending dues, or repeating a customer's last order.",
      previewPdf: "Preview PDF",
      hidePreview: "Hide Preview",
      openPdf: "Open PDF",
      downloadPdf: "Download PDF",
      sendWhatsapp: "Send on WhatsApp",
      whatsappPlaceholder: "Enter WhatsApp number (e.g. 9876543210)",
      saveAndSend: "Save & Send",
      loadingPreview: "Loading PDF preview...",
      previewError: "Could not render inline preview. Use Open PDF or Download PDF above.",
    },
    settings: {
      title: "Shop & User Settings",
      languageTitle: "User Language Preference",
      languageDescription: "Choose your preferred language for the interface and AI assistant.",
      savedNotice: "Language preference saved.",
    },
    modules: {
      customer: "Customer",
      billed: "Billed",
      paid: "Paid",
      outstanding: "Outstanding",
      advance: "Advance",
      action: "Action",
      profile: "Profile",
      remind: "Remind",
      product: "Product",
      unit: "Unit",
      status: "Status",
      restock: "Restock",
      lowStock: "Low Stock",
      inStock: "In Stock",
      order: "Order #",
      items: "Items",
      source: "Source",
      delivery: "Delivery",
      total: "Total",
      cancelled: "Cancelled",
      pending: "Pending",
      scheduled: "Scheduled",
      delivered: "Delivered",
      pickup: "Pickup",
      manual: "Manual",
      chat: "Chat",
      repeat: "Repeat",
      balance: "Balance",
      invoice: "Invoice #",
      cash: "Cash",
      bankTransfer: "Bank Transfer",
      card: "Card",
      method: "Method",
      notes: "Notes",
      amount: "Amount",
      type: "Type",
      delta: "Delta",
      balanceAfter: "Balance After",
      date: "Date",
      category: "Category",
      description: "Description",
      noDeliveries: "No pending deliveries for today.",
      accountsSettled: "All customer accounts are settled.",
      draftedPaymentReminders: "Drafted Payment Reminders",
      noPhoneOnFile: "No phone on file",
      searchCustomers: "Search customers...",
      openingStock: "Opening stock",
      productsDescription: "Authoritative prices and real-time stock levels.",
      ordersDescription: "All confirmed orders created via chat or manual entry.",
      dailyDescription: "Actionable daily dispatch queue and outstanding khata collection list.",
      customersDescription: "Authoritative balances, advances & opening balances from PostgreSQL.",
      switchConversation: "Switch conversation",
      retryWithSameId: "Retry with same ID",
      session: "Session",
      shop: "Shop",
      unavailable: "Unavailable",
      scoped: "Scoped",
      memorySaved: "memory saved",
      memoryCorrected: "memory corrected",
      addCustomer: "Add Customer",
      customerName: "Customer Name",
      phone: "Phone",
      address: "Address",
      addProduct: "Add Product",
      productName: "Product Name",
      price: "Price",
      stock: "Stock",
      createOrder: "Create Order",
      recordPayment: "Record Payment",
      recordExpense: "Record Expense",
      downloadPdf: "Download PDF",
      ledgerTitle: "Customer Ledger",
      invoicesTitle: "Invoices",
      returnsTitle: "Returns & Adjustments",
      suppliersTitle: "Suppliers & Purchases",
      dailyDeliveries: "Pending Deliveries",
      dailyCollections: "Due Collections",
      customersTitle: "Customers & Khata Balances",
      productsTitle: "Products & Catalogue",
      ordersTitle: "Orders",
      paymentsTitle: "Payments & Digital Khata",
      inventoryTitle: "Inventory Movement Ledger",
      expensesTitle: "Expenses",
      dailyOpsTitle: "Daily Deliveries & Collections",
      reportsTitle: "Business Reports",
    },
    landing: {
      whyDhandly: "Why DHANDLY",
      features: "Features",
      howItWorks: "How It Works",
      preview: "Product Preview",
      faq: "FAQ",
      signIn: "Sign In",
      openWorkspace: "Open Workspace",
      signInOrOpen: "Sign In / Open Workspace",
      heroBadge: "Chat-First Business Operating System",
      heroTitleLead: "Tell it what happened.",
      heroTitleAccent: "It handles the business.",
      heroSubtitle:
        "DHANDLY turns natural-language messages into verified orders, invoices, digital khata balances, and live stock updates—built for neighbourhood retailers, wholesalers, and distributors.",
      heroCtaPrimary: "Sign In to Your Shop",
      heroCtaSecondary: "See How It Works",
      trustLedger: "PostgreSQL-backed ledger",
      trustMemory: "Cross-session repeat-order memory",
      liveActionEngine: "Live Action Engine",
      problemHeading: "Why traditional shop recordkeeping slows you down",
      problemSubheading:
        "Shop owners spend hours copying WhatsApp orders into notebooks and chasing pending balances instead of serving customers.",
      featuresHeading: "Everything your shop needs, organized automatically",
      featuresSubheading:
        "Chat is the primary control centre. Structured modules give you full visibility and audit control over every record.",
      howHeading: "How DHANDLY works",
      howSubheading: "Three steps from natural conversation to reconciled business records.",
      previewHeading: "Built like serious daily business software",
      previewSubheading:
        "A clean workspace combining your AI assistant with daily deliveries, collection lists, low-stock alerts, and customer ledgers.",
      launchWorkspace: "Launch Workspace",
      benefitsHeading: "Designed for how local commerce actually runs",
      faqHeading: "Frequently asked questions",
      ctaHeading: "Ready to run your shop through one conversation?",
      ctaSubheading:
        "Sign in to access your DHANDLY workspace, AI Business Assistant, and Digital Khata.",
      ctaButton: "Sign In to DHANDLY",
      footerTagline: "Tell it what happened. It handles the business.",
      contactLabel: "Contact: support@dhandly.in",
      problems: [
        {
          title: "Scattered WhatsApp & phone orders",
          desc: "Orders arrive across calls, WhatsApp texts, and walk-ins—making it easy to miss items or misread quantities.",
        },
        {
          title: "Paper khatas that fall behind",
          desc: "Handwritten ledgers make it hard to track partial payments, calculate exact dues, or send timely reminders.",
        },
        {
          title: "Slow repeat-order lookup",
          desc: "Flipping through old notebooks to remember what a regular customer ordered last week wastes counter time.",
        },
        {
          title: "Outdated stock counts",
          desc: "Without automatic stock deduction per order, fast-moving staples run out before you notice.",
        },
      ],
      featureCards: [
        {
          title: "Digital Khata",
          desc: "Track every customer's billed total, partial payments, and exact outstanding balance in real time.",
        },
        {
          title: "AI Business Chat",
          desc: "Type or speak naturally—record orders, payments, and stock updates from one conversational control centre.",
        },
        {
          title: "Customer Management",
          desc: "Maintain clean customer profiles with phone numbers, delivery notes, and complete order history.",
        },
        {
          title: "Orders & Invoicing",
          desc: "Generate structured orders and itemized invoices automatically with database-verified prices.",
        },
        {
          title: "Payments",
          desc: "Log cash, UPI, or bank transfers and automatically reconcile open invoices FIFO.",
        },
        {
          title: "Outstanding Dues",
          desc: "See who owes what at a glance and draft polite payment reminders in one click.",
        },
        {
          title: "Inventory Ledger",
          desc: "Every sale and restock writes to an immutable stock movement ledger with low-stock alerts.",
        },
        {
          title: "Repeat Orders",
          desc: "Say 'same as last time, plus 2 kg atta'—DHANDLY recalls prior orders and checks live stock.",
        },
      ],
      steps: [
        {
          step: "01",
          title: "Tell DHANDLY",
          desc: 'Type what happened at the counter: "Rahul wants the same order as last time, plus 2 kg atta."',
        },
        {
          step: "02",
          title: "AI Understands & Recalls",
          desc: "DHANDLY retrieves Rahul's scoped Geniffy memory, checks current PostgreSQL prices and stock, and prepares the action.",
        },
        {
          step: "03",
          title: "Business Records Update",
          desc: "Orders, invoices, payments, khata dues, and stock movements update atomically in your database.",
        },
      ],
      benefits: [
        {
          title: "Neighbourhood Retailers",
          points: [
            "Record counter and WhatsApp orders in seconds",
            "Track regular customer credit (khata) accurately",
            "Get alerts before daily staples run out",
          ],
        },
        {
          title: "Wholesalers",
          points: [
            "Handle multi-item repeat orders effortlessly",
            "Generate clean itemized bills and track partial payments",
            "Keep customer-specific order history separated",
          ],
        },
        {
          title: "Distributors",
          points: [
            "Review today's delivery queue in one place",
            "Prioritize daily payment collections",
            "Draft polite payment reminders without manual typing",
          ],
        },
      ],
      faqs: [
        {
          q: "Does DHANDLY replace my paper khata and spreadsheets?",
          a: "Yes. DHANDLY gives you a conversational assistant to record orders, payments, and expenses in seconds, while keeping structured tables for Customers, Orders, Invoices, Payments, and Inventory.",
        },
        {
          q: "How does DHANDLY remember a customer's previous order?",
          a: "DHANDLY pairs PostgreSQL transaction records with Geniffy persistent memory. Each shop has an isolated memory space, and customer context is strictly scoped so one customer's history never leaks to another.",
        },
        {
          q: "Are financial totals calculated by AI or the database?",
          a: "All prices, stock deductions, invoices, and outstanding balances are calculated deterministically in PostgreSQL—never guessed or fabricated by an LLM.",
        },
        {
          q: "Who is DHANDLY built for?",
          a: "DHANDLY is designed for neighbourhood grocery stores, wholesalers, distributors, and local retail shops that manage repeat customers and credit accounts.",
        },
      ],
    },
  },
  bn: {
    nav: {
      overview: "ওভারভিউ",
      assistant: "এআই সহকারী",
      customers: "গ্রাহক",
      dailyOps: "দৈনিক কাজ",
      orders: "অর্ডার",
      payments: "পেমেন্ট",
      invoices: "ইনভয়েস",
      products: "পণ্য",
      inventory: "স্টক",
      returns: "রিটার্ন",
      suppliers: "সরবরাহকারী ও ক্রয়",
      expenses: "খরচ",
      reports: "রিপোর্ট",
      settings: "সেটিংস",
      logout: "লগ আউট",
    },
    common: {
      loading: "লোড হচ্ছে...",
      save: "সংরক্ষণ করুন",
      cancel: "বাতিল",
      confirm: "নিশ্চিত করুন",
      search: "খুঁজুন...",
      noData: "কোনো তথ্য পাওয়া যায়নি।",
      errorGeneric: "একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
      language: "ভাষা",
      selectLanguage: "পছন্দের ভাষা",
    },
    dashboard: {
      todaysSales: "আজকের বিক্রি",
      todaysCollections: "আজকের আদায়",
      totalOutstanding: "মোট বাকি",
      pendingDeliveries: "আজকের ডেলিভারি",
      lowStock: "কম স্টক সতর্কতা",
      customersWithDues: "বাকি থাকা গ্রাহক",
      ordersTodaySuffix: "টি অর্ডার আজ",
      customersPendingSuffix: "জন গ্রাহক বাকি",
      scheduledDispatches: "নির্ধারিত ডেলিভারি",
      needsRestocking: "স্টক পূরণ প্রয়োজন",
      paymentsToCollect: "আদায়যোগ্য পেমেন্ট",
      viewAll: "সব দেখুন",
      noPendingCollections: "কোনো বাকি আদায় নেই।",
      lowStockAlerts: "কম স্টক সতর্কতা",
      allWellStocked: "সব পণ্যে পর্যাপ্ত স্টক আছে।",
      recentActivity: "সাম্প্রতিক কার্যক্রম",
      modeLabel: "মোড",
      modeSupabase: "সুপাবেস লাইভ",
      modeDemo: "লোকাল সিন্থেটিক ডেমো",
      tagline: "কী হয়েছে বলুন। বাকিটা ব্যবসার হিসাব সামলে নেবে।",
      active: "সক্রিয়",
      noKey: "কী নেই",
    },
    assistant: {
      title: "DHANDLY এআই ব্যবসায়িক সহকারী",
      subtitle: "কী হয়েছে বলুন। এটি অর্ডার, ইনভয়েস, খাতা ও স্টক পরিচালনা করে।",
      placeholder: "কী হয়েছে লিখুন (যেমন: 'প্রিয়াকে ৫ কেজি চাল দাও')...",
      send: "পাঠান",
      newSession: "নতুন সেশন",
      confirmAction: "অ্যাকশন নিশ্চিত করুন",
      memoryActive: "জেনিফি মেমরি সক্রিয়",
      thinking: "ভাবছি...",
      emptyTitle: "কী হয়েছে বলুন। বাকিটা ব্যবসার হিসাব সামলে নেবে।",
      emptyDesc:
        "অর্ডার রেকর্ড করা, পেমেন্ট লগ করা, বাকি দেখা বা গ্রাহকের আগের অর্ডার রিপিট করার চেষ্টা করুন।",
      previewPdf: "পিডিএফ প্রিভিউ",
      hidePreview: "প্রিভিউ লুকান",
      openPdf: "পিডিএফ খুলুন",
      downloadPdf: "পিডিএফ ডাউনলোড",
      sendWhatsapp: "হোয়াটসঅ্যাপে পাঠান",
      whatsappPlaceholder: "হোয়াটসঅ্যাপ নম্বর লিখুন (যেমন: 9876543210)",
      saveAndSend: "সেভ ও পাঠান",
      loadingPreview: "পিডিএফ প্রিভিউ লোড হচ্ছে...",
      previewError: "ইনলাইন প্রিভিউ লোড করা যায়নি। উপরের পিডিএফ খুলুন বা ডাউনলোড ব্যবহার করুন।",
    },
    settings: {
      title: "দোকান ও ব্যবহারকারী সেটিংস",
      languageTitle: "ব্যবহারকারীর ভাষার পছন্দ",
      languageDescription: "ইন্টারফেস এবং এআই সহকারীর জন্য আপনার পছন্দের ভাষা বেছে নিন।",
      savedNotice: "ভাষার পছন্দ সংরক্ষিত হয়েছে।",
    },
    modules: {
      customer: "গ্রাহক",
      billed: "মোট বিল",
      paid: "পরিশোধিত",
      outstanding: "বকেয়া",
      advance: "অগ্রিম",
      action: "কাজ",
      profile: "প্রোফাইল",
      remind: "মনে করান",
      product: "পণ্য",
      unit: "একক",
      status: "অবস্থা",
      restock: "স্টক বাড়ান",
      lowStock: "কম স্টক",
      inStock: "স্টকে আছে",
      order: "অর্ডার নম্বর",
      items: "পণ্যসমূহ",
      source: "উৎস",
      delivery: "ডেলিভারি",
      total: "মোট",
      cancelled: "বাতিল",
      pending: "অপেক্ষমাণ",
      scheduled: "নির্ধারিত",
      delivered: "পৌঁছে গেছে",
      pickup: "দোকান থেকে সংগ্রহ",
      manual: "হাতে লেখা",
      chat: "চ্যাট",
      repeat: "পুনরায়",
      balance: "বাকি",
      invoice: "ইনভয়েস নম্বর",
      cash: "নগদ",
      bankTransfer: "ব্যাংক ট্রান্সফার",
      card: "কার্ড",
      method: "পদ্ধতি",
      notes: "মন্তব্য",
      amount: "পরিমাণ",
      type: "ধরন",
      delta: "পরিবর্তন",
      balanceAfter: "পরবর্তী পরিমাণ",
      date: "তারিখ",
      category: "বিভাগ",
      description: "বিবরণ",
      noDeliveries: "আজ কোনো ডেলিভারি বাকি নেই।",
      accountsSettled: "সবার বকেয়া মিটেছে।",
      draftedPaymentReminders: "বকেয়া আদায়ের খসড়া বার্তা",
      noPhoneOnFile: "ফোন নম্বর নেই",
      searchCustomers: "গ্রাহক খুঁজুন...",
      openingStock: "শুরুর স্টক",
      productsDescription: "পণ্যের দাম ও বর্তমান স্টক।",
      ordersDescription: "চ্যাট ও হাতে তৈরি অর্ডারের ইতিহাস।",
      dailyDescription: "আজকের ডেলিভারি ও বকেয়া আদায়ের তালিকা।",
      customersDescription: "গ্রাহকদের বকেয়া ও অগ্রিমের হিসাব।",
      switchConversation: "চ্যাট বদলান",
      retryWithSameId: "একই আইডি দিয়ে আবার চেষ্টা করুন",
      session: "চ্যাট",
      shop: "দোকান",
      unavailable: "অনুপলব্ধ",
      scoped: "নির্দিষ্ট স্মৃতি",
      memorySaved: "স্মৃতি সংরক্ষিত",
      memoryCorrected: "স্মৃতি সংশোধিত",
      addCustomer: "গ্রাহক যোগ করুন",
      customerName: "গ্রাহকের নাম",
      phone: "ফোন",
      address: "ঠিকানা",
      addProduct: "পণ্য যোগ করুন",
      productName: "পণ্যের নাম",
      price: "মূল্য",
      stock: "স্টক",
      createOrder: "অর্ডার তৈরি করুন",
      recordPayment: "পেমেন্ট রেকর্ড করুন",
      recordExpense: "খরচ রেকর্ড করুন",
      downloadPdf: "পিডিএফ ডাউনলোড",
      ledgerTitle: "গ্রাহক লেজার",
      invoicesTitle: "ইনভয়েস",
      returnsTitle: "রিটার্ন ও সমন্বয়",
      suppliersTitle: "সরবরাহকারী ও ক্রয়",
      dailyDeliveries: "বাকি ডেলিভারি",
      dailyCollections: "বাকি আদায়",
      customersTitle: "গ্রাহক ও খাতা ব্যালেন্স",
      productsTitle: "পণ্য ও ক্যাটালগ",
      ordersTitle: "অর্ডার",
      paymentsTitle: "পেমেন্ট ও ডিজিটাল খাতা",
      inventoryTitle: "স্টক মুভমেন্ট লেজার",
      expensesTitle: "খরচ",
      dailyOpsTitle: "দৈনিক ডেলিভারি ও আদায়",
      reportsTitle: "ব্যবসায়িক রিপোর্ট",
    },
    landing: {
      whyDhandly: "কেন DHANDLY",
      features: "বৈশিষ্ট্য",
      howItWorks: "কিভাবে কাজ করে",
      preview: "প্রোডাক্ট প্রিভিউ",
      faq: "প্রশ্নোত্তর",
      signIn: "সাইন ইন",
      openWorkspace: "ওয়ার্কস্পেস খুলুন",
      signInOrOpen: "সাইন ইন / ওয়ার্কস্পেস খুলুন",
      heroBadge: "চ্যাট-প্রথম ব্যবসায়িক অপারেটিং সিস্টেম",
      heroTitleLead: "কী হয়েছে বলুন।",
      heroTitleAccent: "বাকিটা DHANDLY সামলাবে।",
      heroSubtitle:
        "DHANDLY স্বাভাবিক ভাষার বার্তাকে যাচাইকৃত অর্ডার, ইনভয়েস, ডিজিটাল খাতা ব্যালেন্স এবং লাইভ স্টক আপডেটে রূপান্তর করে—পাড়ার মুদি দোকান, পাইকার ও ডিস্ট্রিবিউটরদের জন্য তৈরি।",
      heroCtaPrimary: "আপনার দোকানে সাইন ইন করুন",
      heroCtaSecondary: "কিভাবে কাজ করে দেখুন",
      trustLedger: "PostgreSQL-ভিত্তিক খাতা",
      trustMemory: "ক্রস-সেশন রিপিট-অর্ডার মেমরি",
      liveActionEngine: "লাইভ অ্যাকশন ইঞ্জিন",
      problemHeading: "পুরনো খাতার হিসাব কেন আপনার ব্যবসার গতি কমিয়ে দেয়",
      problemSubheading:
        "দোকান মালিকদের প্রতিদিন ঘণ্টার পর ঘণ্টা হোয়াটসঅ্যাপ অর্ডার খাতায় তুলতে আর বাকি হিসাব খুঁজতে সময় নষ্ট হয়।",
      featuresHeading: "আপনার দোকানের প্রয়োজনীয় সবকিছু, স্বয়ংক্রিয়ভাবে সাজানো",
      featuresSubheading:
        "চ্যাট হলো মূল নিয়ন্ত্রণ কেন্দ্র। আর স্ট্রাকচার্ড মডিউল প্রতিটি রেকর্ডের সম্পূর্ণ হিসাব ও অডিট নিয়ন্ত্রণ দেয়।",
      howHeading: "DHANDLY কিভাবে কাজ করে",
      howSubheading: "স্বাভাবিক কথোপকথন থেকে নির্ভুল ব্যবসায়িক রেকর্ডে তিনটি ধাপ।",
      previewHeading: "দৈনন্দিন নির্ভরযোগ্য ব্যবসার সফটওয়্যারের মতো তৈরি",
      previewSubheading:
        "একটি পরিচ্ছন্ন ওয়ার্কস্পেস যেখানে এআই সহকারীর সাথে দৈনিক ডেলিভারি, আদায় তালিকা, কম স্টক সতর্কতা ও গ্রাহক লেজার একসাথে থাকে।",
      launchWorkspace: "ওয়ার্কস্পেস খুলুন",
      benefitsHeading: "স্থানীয় ব্যবসা যেভাবে চলে, ঠিক সেভাবেই তৈরি",
      faqHeading: "সচরাচর জিজ্ঞাসিত প্রশ্ন",
      ctaHeading: "একটি কথোপকথনের মাধ্যমে আপনার দোকান চালাতে প্রস্তুত?",
      ctaSubheading:
        "আপনার DHANDLY ওয়ার্কস্পেস, এআই ব্যবসায়িক সহকারী এবং ডিজিটাল খাতা ব্যবহার করতে সাইন ইন করুন।",
      ctaButton: "DHANDLY-তে সাইন ইন করুন",
      footerTagline: "কী হয়েছে বলুন। বাকিটা ব্যবসার হিসাব সামলে নেবে।",
      contactLabel: "যোগাযোগ: support@dhandly.in",
      problems: [
        {
          title: "ছড়িয়ে থাকা হোয়াটসঅ্যাপ ও ফোন অর্ডার",
          desc: "কল, হোয়াটসঅ্যাপ মেসেজ ও দোকানের অর্ডার একসাথে সামলাতে গিয়ে আইটেম বা পরিমাণ ভুল হওয়ার ঝুঁকি থাকে।",
        },
        {
          title: "পিছিয়ে পড়া কাগজের খাতা",
          desc: "হাতে লেখা খাতায় আংশিক পেমেন্ট, সঠিক বাকি হিসাব রাখা এবং সময়মতো রিমাইন্ডার পাঠানো কঠিন।",
        },
        {
          title: "ধীরগতির রিপিট-অর্ডার খোঁজা",
          desc: "নিয়মিত গ্রাহক গত সপ্তাহে কী নিয়েছিলেন তা পুরনো খাতা উল্টে খুঁজতে কাউন্টারের মূল্যবান সময় নষ্ট হয়।",
        },
        {
          title: "অসঠিক স্টক হিসাব",
          desc: "প্রতিটি অর্ডারের সাথে স্বয়ংক্রিয় স্টক কমানো না হলে প্রয়োজনীয় পণ্য কখন শেষ হয়ে যায় বোঝা যায় না।",
        },
      ],
      featureCards: [
        {
          title: "ডিজিটাল খাতা",
          desc: "প্রতিটি গ্রাহকের মোট বিল, আংশিক পেমেন্ট এবং সঠিক বাকি ব্যালেন্স রিয়েল-টাইমে দেখুন।",
        },
        {
          title: "এআই ব্যবসায়িক চ্যাট",
          desc: "স্বাভাবিকভাবে লিখুন—একটি চ্যাট থেকেই অর্ডার, পেমেন্ট ও স্টক আপডেট রেকর্ড করুন।",
        },
        {
          title: "গ্রাহক ব্যবস্থাপনা",
          desc: "ফোন নম্বর, ডেলিভারি নোট ও সম্পূর্ণ অর্ডার ইতিহাসসহ পরিচ্ছন্ন গ্রাহক প্রোফাইল রাখুন।",
        },
        {
          title: "অর্ডার ও ইনভয়েসিং",
          desc: "ডাটাবেস-যাচাইকৃত মূল্যে স্বয়ংক্রিয়ভাবে অর্ডার ও আইটেমভিত্তিক ইনভয়েস তৈরি করুন।",
        },
        {
          title: "পেমেন্ট",
          desc: "নগদ, UPI বা ব্যাংক ট্রান্সফার লগ করুন এবং খোলা ইনভয়েস স্বয়ংক্রিয়ভাবে সমন্বয় করুন।",
        },
        {
          title: "বাকি হিসাব",
          desc: "এক নজরে কার কাছে কত পাওনা আছে দেখুন এবং সহজেই পেমেন্ট রিমাইন্ডার পাঠান।",
        },
        {
          title: "স্টক লেজার",
          desc: "প্রতিটি বিক্রি ও রিস্টক অপরিবর্তনীয় স্টক লেজারে লেখা হয় সাথে থাকে কম-স্টক সতর্কতা।",
        },
        {
          title: "রিপিট অর্ডার",
          desc: "বলুন 'আগের বারের মতোই, সাথে ২ কেজি আটা'—DHANDLY আগের অর্ডার মনে করে লাইভ স্টক যাচাই করে।",
        },
      ],
      steps: [
        {
          step: "০১",
          title: "DHANDLY-কে বলুন",
          desc: 'কাউন্টারে কী হয়েছে লিখুন: "রাহুল আগের বারের মতোই অর্ডার নেবে, সাথে ২ কেজি আটা।"',
        },
        {
          step: "০২",
          title: "এআই বোঝে ও মনে রাখে",
          desc: "DHANDLY রাহুলের স্কোপড জেনিফি মেমরি থেকে তথ্য নেয়, বর্তমান মূল্য ও স্টক যাচাই করে এবং অ্যাকশন প্রস্তুত করে।",
        },
        {
          step: "০৩",
          title: "ব্যবসায়িক রেকর্ড আপডেট হয়",
          desc: "অর্ডার, ইনভয়েস, পেমেন্ট, খাতার বাকি এবং স্টক মুভমেন্ট ডাটাবেসে নির্ভুলভাবে আপডেট হয়।",
        },
      ],
      benefits: [
        {
          title: "পাড়ার খুচরা বিক্রেতা",
          points: [
            "কয়েক সেকেন্ডে কাউন্টার ও হোয়াটসঅ্যাপ অর্ডার রেকর্ড করুন",
            "নিয়মিত গ্রাহকদের বাকির খাতা নির্ভুলভাবে রাখুন",
            "নিত্যপ্রয়োজনীয় পণ্য শেষ হওয়ার আগেই সতর্কতা পান",
          ],
        },
        {
          title: "পাইকারি বিক্রেতা",
          points: [
            "একাধিক আইটেমের রিপিট অর্ডার সহজেই সামলান",
            "পরিচ্ছন্ন আইটেমাইজড বিল তৈরি ও আংশিক পেমেন্ট ট্র্যাক করুন",
            "প্রতিটি গ্রাহকের অর্ডার ইতিহাস আলাদাভাবে সংরক্ষণ করুন",
          ],
        },
        {
          title: "ডিস্ট্রিবিউটর",
          points: [
            "এক জায়গায় আজকের ডেলিভারি তালিকা দেখুন",
            "দৈনিক পেমেন্ট আদায়কে অগ্রাধিকার দিন",
            "হাতে টাইপ না করেই বিনয়ী পেমেন্ট রিমাইন্ডার তৈরি করুন",
          ],
        },
      ],
      faqs: [
        {
          q: "DHANDLY কি আমার কাগজের খাতা এবং স্প্রেডশিটের জায়গা নিতে পারবে?",
          a: "হ্যাঁ। DHANDLY আপনাকে কয়েক সেকেন্ডে অর্ডার, পেমেন্ট ও খরচ রেকর্ড করার জন্য এআই সহকারী দেয় এবং গ্রাহক, অর্ডার, ইনভয়েস, পেমেন্ট ও স্টকের জন্য পরিচ্ছন্ন টেবিল বজায় রাখে।",
        },
        {
          q: "DHANDLY কিভাবে গ্রাহকের আগের অর্ডার মনে রাখে?",
          a: "DHANDLY PostgreSQL লেনদেনের রেকর্ডের সাথে জেনিফি স্থায়ী মেমরি যুক্ত করে। প্রতিটি দোকানের আলাদা মেমরি স্পেস থাকে এবং এক গ্রাহকের তথ্য অন্য গ্রাহকের সাথে মিশে যায় না।",
        },
        {
          q: "আর্থিক হিসাব কি এআই করে নাকি ডাটাবেস?",
          a: "সমস্ত দাম, স্টক কমানো, ইনভয়েস এবং বাকি ব্যালেন্স PostgreSQL-এ নির্ভুলভাবে হিসাব করা হয়—এআই কখনোই অনুমান করে না।",
        },
        {
          q: "DHANDLY কাদের জন্য তৈরি?",
          a: "পাড়ার মুদি দোকান, পাইকার, ডিস্ট্রিবিউটর এবং স্থানীয় খুচরা ব্যবসায়ীদের জন্য তৈরি যারা নিয়মিত গ্রাহক ও বাকির খাতা পরিচালনা করেন।",
        },
      ],
    },
  },
  hi: {
    nav: {
      overview: "ओवरव्यू",
      assistant: "एआई सहायक",
      customers: "ग्राहक",
      dailyOps: "दैनिक कार्य",
      orders: "ऑर्डर",
      payments: "भुगतान",
      invoices: "इनवॉइस",
      products: "उत्पाद",
      inventory: "स्टॉक",
      returns: "रिटर्न",
      suppliers: "आपूर्तिकर्ता और खरीद",
      expenses: "खर्च",
      reports: "रिपोर्ट",
      settings: "सेटिंग्स",
      logout: "लॉग आउट",
    },
    common: {
      loading: "लोड हो रहा है...",
      save: "सहेजें",
      cancel: "रद्द करें",
      confirm: "पुष्टि करें",
      search: "खोजें...",
      noData: "कोई रिकॉर्ड नहीं मिला।",
      errorGeneric: "कुछ गलत हो गया। कृपया पुनः प्रयास करें।",
      language: "भाषा",
      selectLanguage: "पसंदीदा भाषा",
    },
    dashboard: {
      todaysSales: "आज की बिक्री",
      todaysCollections: "आज की वसूली",
      totalOutstanding: "बकाया राशि",
      pendingDeliveries: "आज की डिलीवरी",
      lowStock: "कम स्टॉक अलर्ट",
      customersWithDues: "बकाया वाले ग्राहक",
      ordersTodaySuffix: "ऑर्डर आज",
      customersPendingSuffix: "ग्राहक बकाया",
      scheduledDispatches: "निर्धारित डिस्पैच",
      needsRestocking: "रीस्टॉकिंग आवश्यक",
      paymentsToCollect: "वसूली के भुगतान",
      viewAll: "सभी देखें",
      noPendingCollections: "कोई बकाया वसूली नहीं।",
      lowStockAlerts: "कम स्टॉक अलर्ट",
      allWellStocked: "सभी उत्पाद पर्याप्त स्टॉक में हैं।",
      recentActivity: "हाल की गतिविधि",
      modeLabel: "मोड",
      modeSupabase: "सुपाबेस लाइव",
      modeDemo: "लोकल सिंथेटिक डेमो",
      tagline: "बताएं क्या हुआ। बाकी व्यापार यह संभाल लेगा।",
      active: "सक्रिय",
      noKey: "कुंजी नहीं",
    },
    assistant: {
      title: "DHANDLY एआई बिज़नेस असिस्टेंट",
      subtitle: "बताएं क्या हुआ। यह ऑर्डर, इनवॉइस, खाता और स्टॉक संभालता है।",
      placeholder: "बताएं क्या हुआ (जैसे: 'प्रिया को 5 किलो चावल दो')...",
      send: "भेजें",
      newSession: "नया सत्र",
      confirmAction: "कार्रवाई की पुष्टि करें",
      memoryActive: "जेनिफी मेमोरी सक्रिय",
      thinking: "सोच रहा हूँ...",
      emptyTitle: "बताएं क्या हुआ। बाकी व्यापार यह संभाल लेगा।",
      emptyDesc:
        "ऑर्डर दर्ज करने, भुगतान लिखने, बकाया देखने या ग्राहक का पिछला ऑर्डर दोहराने का प्रयास करें।",
      previewPdf: "पीडीएफ प्रीव्यू",
      hidePreview: "प्रीव्यू छिपाएं",
      openPdf: "पीडीएफ खोलें",
      downloadPdf: "पीडीएफ डाउनलोड",
      sendWhatsapp: "व्हाट्सएप पर भेजें",
      whatsappPlaceholder: "व्हाट्सएप नंबर दर्ज करें (जैसे: 9876543210)",
      saveAndSend: "सहेजें और भेजें",
      loadingPreview: "पीडीएफ प्रीव्यू लोड हो रहा है...",
      previewError: "इनलाइन प्रीव्यू लोड नहीं हो सका। ऊपर पीडीएफ खोलें या डाउनलोड का उपयोग करें।",
    },
    settings: {
      title: "दुकान और उपयोगकर्ता सेटिंग्स",
      languageTitle: "उपयोगकर्ता भाषा प्राथमिकता",
      languageDescription: "इंटरफ़ेस और एआई सहायक के लिए अपनी पसंदीदा भाषा चुनें।",
      savedNotice: "भाषा प्राथमिकता सहेजी गई।",
    },
    modules: {
      customer: "ग्राहक",
      billed: "कुल बिल",
      paid: "भुगतान",
      outstanding: "बकाया",
      advance: "अग्रिम",
      action: "कार्रवाई",
      profile: "प्रोफ़ाइल",
      remind: "याद दिलाएँ",
      product: "उत्पाद",
      unit: "इकाई",
      status: "स्थिति",
      restock: "स्टॉक बढ़ाएँ",
      lowStock: "कम स्टॉक",
      inStock: "स्टॉक में है",
      order: "ऑर्डर नंबर",
      items: "सामान",
      source: "स्रोत",
      delivery: "डिलीवरी",
      total: "कुल",
      cancelled: "रद्द",
      pending: "लंबित",
      scheduled: "निर्धारित",
      delivered: "पहुंचाया गया",
      pickup: "दुकान से लें",
      manual: "मैन्युअल",
      chat: "चैट",
      repeat: "दोबारा",
      balance: "शेष",
      invoice: "चालान नंबर",
      cash: "नकद",
      bankTransfer: "बैंक ट्रांसफ़र",
      card: "कार्ड",
      method: "तरीका",
      notes: "नोट",
      amount: "राशि",
      type: "प्रकार",
      delta: "बदलाव",
      balanceAfter: "बाद का शेष",
      date: "तारीख",
      category: "श्रेणी",
      description: "विवरण",
      noDeliveries: "आज कोई डिलीवरी बाकी नहीं है।",
      accountsSettled: "सभी का हिसाब चुकता है।",
      draftedPaymentReminders: "भुगतान के लिए मसौदे",
      noPhoneOnFile: "फ़ोन नंबर नहीं है",
      searchCustomers: "ग्राहक खोजें...",
      openingStock: "शुरुआती स्टॉक",
      productsDescription: "उत्पादों की कीमत और मौजूदा स्टॉक।",
      ordersDescription: "चैट और मैन्युअल ऑर्डर का इतिहास।",
      dailyDescription: "आज की डिलीवरी और बकाया वसूली की सूची।",
      customersDescription: "ग्राहकों के बकाये और अग्रिम का हिसाब।",
      switchConversation: "चैट बदलें",
      retryWithSameId: "उसी आईडी से फिर प्रयास करें",
      session: "सत्र",
      shop: "दुकान",
      unavailable: "उपलब्ध नहीं",
      scoped: "सीमित स्मृति",
      memorySaved: "यादें सहेजी गईं",
      memoryCorrected: "यादें सुधारी गईं",
      addCustomer: "ग्राहक जोड़ें",
      customerName: "ग्राहक का नाम",
      phone: "फ़ोन",
      address: "पता",
      addProduct: "उत्पाद जोड़ें",
      productName: "उत्पाद का नाम",
      price: "कीमत",
      stock: "स्टॉक",
      createOrder: "ऑर्डर बनाएं",
      recordPayment: "भुगतान दर्ज करें",
      recordExpense: "खर्च दर्ज करें",
      downloadPdf: "पीडीएफ डाउनलोड करें",
      ledgerTitle: "ग्राहक खाता बही",
      invoicesTitle: "इनवॉइस",
      returnsTitle: "रिटर्न और समायोजन",
      suppliersTitle: "आपूर्तिकर्ता और खरीद",
      dailyDeliveries: "बाकी डिलीवरी",
      dailyCollections: "बाकी वसूली",
      customersTitle: "ग्राहक और खाता बकाया",
      productsTitle: "उत्पाद और कैटलॉग",
      ordersTitle: "ऑर्डर",
      paymentsTitle: "भुगतान और डिजिटल खाता",
      inventoryTitle: "स्टॉक मूवमेंट लेजर",
      expensesTitle: "खर्च",
      dailyOpsTitle: "दैनिक डिलीवरी और वसूली",
      reportsTitle: "व्यापार रिपोर्ट",
    },
    landing: {
      whyDhandly: "DHANDLY क्यों",
      features: "विशेषताएं",
      howItWorks: "यह कैसे काम करता है",
      preview: "प्रोडक्ट प्रीव्यू",
      faq: "सामान्य प्रश्न",
      signIn: "साइन इन",
      openWorkspace: "वर्कस्पेस खोलें",
      signInOrOpen: "साइन इन / वर्कस्पेस खोलें",
      heroBadge: "चैट-फर्स्ट बिज़नेस ऑपरेटिंग सिस्टम",
      heroTitleLead: "बताएं क्या हुआ।",
      heroTitleAccent: "बाकी व्यापार यह संभाल लेगा।",
      heroSubtitle:
        "DHANDLY सामान्य भाषा के संदेशों को सत्यापित ऑर्डर, इनवॉइस, डिजिटल खाता बैलेंस और लाइव स्टॉक अपडेट में बदलता है—किराना दुकानों, थोक विक्रेताओं और वितरकों के लिए निर्मित।",
      heroCtaPrimary: "अपनी दुकान में साइन इन करें",
      heroCtaSecondary: "यह कैसे काम करता है देखें",
      trustLedger: "PostgreSQL-आधारित खाता",
      trustMemory: "क्रॉस-सेशन रिपीट-ऑर्डर मेमोरी",
      liveActionEngine: "लाइव एक्शन इंजन",
      problemHeading: "पारंपरिक दुकान रिकॉर्ड रखने से काम धीमा क्यों होता है",
      problemSubheading:
        "दुकान मालिक ग्राहकों की सेवा करने के बजाय व्हाट्सएप ऑर्डर कॉपी करने और बकाया हिसाब खोजने में घंटे बिता देते हैं।",
      featuresHeading: "आपकी दुकान की हर ज़रूरत, स्वचालित रूप से व्यवस्थित",
      featuresSubheading:
        "चैट मुख्य नियंत्रण केंद्र है। संरचित मॉड्यूल आपको हर रिकॉर्ड पर पूर्ण दृश्यता और ऑडिट नियंत्रण देते हैं।",
      howHeading: "DHANDLY कैसे काम करता है",
      howSubheading: "सामान्य बातचीत से सटीक व्यापारिक रिकॉर्ड तक तीन आसान कदम।",
      previewHeading: "रोज़मर्रा के विश्वसनीय बिज़नेस सॉफ्टवेयर की तरह निर्मित",
      previewSubheading:
        "एक स्वच्छ वर्कस्पेस जो आपके एआई सहायक को दैनिक डिलीवरी, वसूली सूची, कम स्टॉक अलर्ट और ग्राहक खातों के साथ जोड़ता है।",
      launchWorkspace: "वर्कस्पेस खोलें",
      benefitsHeading: "स्थानीय व्यापार जिस तरह चलता है, उसी के लिए डिज़ाइन किया गया",
      faqHeading: "अक्सर पूछे जाने वाले प्रश्न",
      ctaHeading: "क्या आप एक बातचीत से अपनी दुकान चलाने के लिए तैयार हैं?",
      ctaSubheading:
        "अपने DHANDLY वर्कस्पेस, एआई बिज़नेस असिस्टेंट और डिजिटल खाता का उपयोग करने के लिए साइन इन करें।",
      ctaButton: "DHANDLY में साइन इन करें",
      footerTagline: "बताएं क्या हुआ। बाकी व्यापार यह संभाल लेगा।",
      contactLabel: "संपर्क: support@dhandly.in",
      problems: [
        {
          title: "बिखरे हुए व्हाट्सएप और फ़ोन ऑर्डर",
          desc: "कॉल, व्हाट्सएप और काउंटर पर आने वाले ऑर्डर के बीच आइटम छूटना या मात्रा गलत पढ़ना आम बात है।",
        },
        {
          title: "पीछे छूटता कागज़ी खाता",
          desc: "हाथ से लिखे खातों में आंशिक भुगतान ट्रैक करना, सटीक बकाया जोड़ना और समय पर रिमाइंडर भेजना कठिन होता है।",
        },
        {
          title: "धीमी रिपीट-ऑर्डर खोज",
          desc: "नियमित ग्राहक ने पिछले सप्ताह क्या मंगवाया था, यह पुरानी कॉपियों में ढूंढने से काउंटर का समय बर्बाद होता है।",
        },
        {
          title: "पुराने स्टॉक आंकड़े",
          desc: "हर ऑर्डर पर स्वचालित स्टॉक कटौती के बिना तेज़ी से बिकने वाला सामान बिना पता चले खत्म हो जाता है।",
        },
      ],
      featureCards: [
        {
          title: "डिजिटल खाता",
          desc: "हर ग्राहक का कुल बिल, आंशिक भुगतान और सटीक बकाया बैलेंस रियल-टाइम में ट्रैक करें।",
        },
        {
          title: "एआई बिज़नेस चैट",
          desc: "सामान्य रूप से लिखें—एक ही चैट नियंत्रण केंद्र से ऑर्डर, भुगतान और स्टॉक अपडेट दर्ज करें।",
        },
        {
          title: "ग्राहक प्रबंधन",
          desc: "फ़ोन नंबर, डिलीवरी नोट्स और संपूर्ण ऑर्डर इतिहास के साथ स्वच्छ ग्राहक प्रोफ़ाइल रखें।",
        },
        {
          title: "ऑर्डर और इनवॉइसिंग",
          desc: "डेटाबेस-सत्यापित कीमतों के साथ स्वचालित रूप से संरचित ऑर्डर और आइटम-वार बिल बनाएं।",
        },
        {
          title: "भुगतान",
          desc: "नकद, UPI या बैंक ट्रांसफर दर्ज करें और खुले इनवॉइस स्वचालित रूप से समायोजित करें।",
        },
        {
          title: "बकाया राशि",
          desc: "एक नज़र में देखें किस पर कितना बकाया है और एक क्लिक में विनम्र भुगतान रिमाइंडर भेजें।",
        },
        {
          title: "स्टॉक लेजर",
          desc: "हर बिक्री और रीस्टॉक कम-स्टॉक अलर्ट के साथ एक अपरिवर्तनीय स्टॉक मूवमेंट लेजर में दर्ज होता है।",
        },
        {
          title: "रिपीट ऑर्डर",
          desc: "कहें 'पिछली बार जैसा ही, साथ में 2 किलो आटा'—DHANDLY पुराने ऑर्डर याद कर लाइव स्टॉक जांचता है।",
        },
      ],
      steps: [
        {
          step: "01",
          title: "DHANDLY को बताएं",
          desc: 'काउंटर पर क्या हुआ लिखें: "राहुल को पिछली बार जैसा ही ऑर्डर चाहिए, साथ में 2 किलो आटा।"',
        },
        {
          step: "02",
          title: "एआई समझता और याद रखता है",
          desc: "DHANDLY राहुल की स्कोप्ड जेनिफी मेमोरी लाता है, वर्तमान PostgreSQL कीमतें और स्टॉक जांचता है, और कार्रवाई तैयार करता है।",
        },
        {
          step: "03",
          title: "व्यापार रिकॉर्ड अपडेट होते हैं",
          desc: "ऑर्डर, इनवॉइस, भुगतान, खाता बकाया और स्टॉक मूवमेंट आपके डेटाबेस में सटीक रूप से अपडेट होते हैं।",
        },
      ],
      benefits: [
        {
          title: "किराना और खुदरा दुकानें",
          points: [
            "काउंटर और व्हाट्सएप ऑर्डर सेकंडों में दर्ज करें",
            "नियमित ग्राहकों का उधार (खाता) सटीक रूप से ट्रैक करें",
            "रोज़मर्रा का सामान खत्म होने से पहले अलर्ट पाएं",
          ],
        },
        {
          title: "थोक विक्रेता",
          points: [
            "कई आइटम वाले रिपीट ऑर्डर आसानी से संभालें",
            "साफ़ आइटम-वार बिल बनाएं और आंशिक भुगतान ट्रैक करें",
            "हर ग्राहक का ऑर्डर इतिहास अलग रखें",
          ],
        },
        {
          title: "वितरक",
          points: [
            "एक ही स्थान पर आज की डिलीवरी कतार देखें",
            "दैनिक भुगतान वसूली को प्राथमिकता दें",
            "मैन्युअल टाइप किए बिना विनम्र भुगतान रिमाइंडर बनाएं",
          ],
        },
      ],
      faqs: [
        {
          q: "क्या DHANDLY मेरे कागज़ी खाते और स्प्रेडशीट की जगह ले सकता है?",
          a: "हाँ। DHANDLY आपको सेकंडों में ऑर्डर, भुगतान और खर्च दर्ज करने के लिए एआई सहायक देता है, साथ ही ग्राहकों, ऑर्डर, इनवॉइस, भुगतान और स्टॉक के लिए संरचित तालिकाएं भी रखता है।",
        },
        {
          q: "DHANDLY ग्राहक के पिछले ऑर्डर को कैसे याद रखता है?",
          a: "DHANDLY PostgreSQL लेन-देन रिकॉर्ड को जेनिफी स्थायी मेमोरी के साथ जोड़ता है। हर दुकान का अलग मेमोरी स्पेस होता है और एक ग्राहक का डेटा दूसरे से कभी नहीं मिलता।",
        },
        {
          q: "क्या वित्तीय गणना एआई करता है या डेटाबेस?",
          a: "सभी कीमतें, स्टॉक कटौती, इनवॉइस और बकाया बैलेंस PostgreSQL में सटीक रूप से गणना किए जाते हैं—एआई द्वारा कभी अनुमान नहीं लगाए जाते।",
        },
        {
          q: "DHANDLY किसके लिए बनाया गया है?",
          a: "DHANDLY किराना दुकानों, थोक विक्रेताओं, वितरकों और स्थानीय खुदरा दुकानों के लिए बनाया गया है जो नियमित ग्राहकों और उधार खातों का प्रबंधन करते हैं।",
        },
      ],
    },
  },
};

export function getTranslation(lang: SupportedLanguage): TranslationDictionary {
  return TRANSLATIONS[lang] || TRANSLATIONS.en;
}
