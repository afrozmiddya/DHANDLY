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
  };
  assistant: {
    placeholder: string;
    send: string;
    newSession: string;
    confirmAction: string;
    memoryActive: string;
    thinking: string;
  };
  settings: {
    title: string;
    languageTitle: string;
    languageDescription: string;
    savedNotice: string;
  };
  modules: {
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
      totalOutstanding: "Total Outstanding",
      pendingDeliveries: "Pending Deliveries",
      lowStock: "Low Stock Items",
      customersWithDues: "Customers with Dues",
    },
    assistant: {
      placeholder: "Tell DHANDLY what happened (e.g., 'Give Priya 5 kg rice')...",
      send: "Send",
      newSession: "New Session",
      confirmAction: "Confirm Transaction",
      memoryActive: "Geniffy Memory Active",
      thinking: "Thinking...",
    },
    settings: {
      title: "Shop & User Settings",
      languageTitle: "User Language Preference",
      languageDescription: "Choose your preferred language for the interface and AI assistant.",
      savedNotice: "Language preference saved.",
    },
    modules: {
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
      pendingDeliveries: "বাকি ডেলিভারি",
      lowStock: "কম স্টক পণ্য",
      customersWithDues: "বাকি থাকা গ্রাহক",
    },
    assistant: {
      placeholder: "কী হয়েছে লিখুন (যেমন: 'প্রিয়াকে ৫ কেজি চাল দাও')...",
      send: "পাঠান",
      newSession: "নতুন সেশন",
      confirmAction: "লেনদেন নিশ্চিত করুন",
      memoryActive: "জেনিফি মেমরি সক্রিয়",
      thinking: "ভাবছি...",
    },
    settings: {
      title: "দোকান ও ব্যবহারকারী সেটিংস",
      languageTitle: "ব্যবহারকারীর ভাষার পছন্দ",
      languageDescription: "ইন্টারফেস এবং এআই সহকারীর জন্য আপনার পছন্দের ভাষা বেছে নিন।",
      savedNotice: "ভাষার পছন্দ সংরক্ষিত হয়েছে।",
    },
    modules: {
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
      totalOutstanding: "कुल बकाया",
      pendingDeliveries: "बाकी डिलीवरी",
      lowStock: "कम स्टॉक उत्पाद",
      customersWithDues: "बकाया वाले ग्राहक",
    },
    assistant: {
      placeholder: "बताएं क्या हुआ (जैसे: 'प्रिया को 5 किलो चावल दो')...",
      send: "भेजें",
      newSession: "नया सत्र",
      confirmAction: "लेन-देन की पुष्टि करें",
      memoryActive: "जेनिफी मेमोरी सक्रिय",
      thinking: "सोच रहा हूँ...",
    },
    settings: {
      title: "दुकान और उपयोगकर्ता सेटिंग्स",
      languageTitle: "उपयोगकर्ता भाषा प्राथमिकता",
      languageDescription: "इंटरफ़ेस और एआई सहायक के लिए अपनी पसंदीदा भाषा चुनें।",
      savedNotice: "भाषा प्राथमिकता सहेजी गई।",
    },
    modules: {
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
    },
  },
};

export function getTranslation(lang: SupportedLanguage): TranslationDictionary {
  return TRANSLATIONS[lang] || TRANSLATIONS.en;
}
