// The frame of the staff console and the pages added with it (specs/09 §1, docs/DESIGN.md "Staff console").
export const staffConsole = {
  product: "Operations", search: "Search", build: "Build {version}",
  menu: { open: "Open menu", close: "Close menu", title: "Menu" },
  group: { operate: "Operate", network: "Network", money: "Money", control: "Control", records: "Records", account: "Account" },
  nav: { overview: "Overview", referrals: "Referrals and credits", system: "System" },
  account: { open: "Account" },
  notices: {
    title: "Notifications", unreadCount: "{quantity, plural, one {Notifications, # unread} other {Notifications, # unread}}", all: "All", unread: "Unread", markAll: "Mark all read",
    empty: "Nothing is waiting", emptyUnread: "You have read everything", emptyBody: "Open problems, cases that need a reply and stores to review show up here.",
    end: "That is everything", urgent: "Urgent", review: "Ready for review", reply: "Needs a reply",
  },
  signOut: { failed: "You are still signed in", failedBody: "The sign-out did not reach the server. Check your connection and try again. Close this browser if you are leaving the desk." },
  problem: { body: "This page could not be loaded. Nothing was changed. Try again; if it keeps happening, tell the engineer on call.", code: "Code {code}" },
  missing: { title: "Nothing at this address", body: "The link may be old, or the thing it points to is not yours to open. Nothing was changed.", home: "Back to the overview" },
  verify: { aside: "Every order, store and payout on the network runs through this console. That is why it asks twice." },
  newBuild: { title: "A new version is ready.", body: "Reload to get it. Text you have typed and not saved on this page will be lost.", reload: "Reload" },
  system: {
    lead: "This API process, its machine and the database. Updated {time}", scope: "These figures come from the API instance that answered. Each instance keeps its own, and a restart starts them from zero.",
    figures: {
      cpu: "Processor, this process", load: "{quantity, plural, one {Load {load} on # core} other {Load {load} on # cores}}", memory: "Memory in use", heap: "Heap {share} full",
      requests: "Requests, last minute", errors: "{quantity, plural, one {# server error in the last hour} other {# server errors in the last hour}}", noErrors: "No server errors in the last hour",
      loop: "Event loop delay", ms: "{quantity} ms", loopSlow: "Answers are running late", loopFine: "99 of 100 timers, last minute",
    },
    traffic: { title: "Requests per minute", hint: "The last hour, this instance. Health probes are left out.", unit: "requests", total: "Requests", errors: "Server errors", slow: "Took a second or more" },
    capacity: { title: "Room left", hint: "A bar turns red past nine tenths.", heap: "Heap of this process", machine: "Memory of the machine", disk: "Disk", connections: "Database connections" },
    running: { title: "What is running", version: "Commit", started: "Started", uptime: "Up for", runtime: "Runtime", database: "Database size", outbox: "Work waiting to be sent", outboxOldest: "{quantity}, oldest {age}" },
  },
  overview: {
    when: "{day} · updated {time}", openLive: "Open the live board",
    needs: {
      title: "Needs a person", none: "Nothing is waiting", noneBody: "Problems past their deadline, cases without a reply and stores to review show up here.", open: "Open",
      overdue: "{quantity, plural, one {# problem is past its deadline} other {# problems are past their deadline}}", overdueBody: "The oldest come first on the exceptions page.",
      unwatched: "{quantity, plural, one {# store has orders and nobody at the screen} other {# stores have orders and nobody at the screen}}", unwatchedBody: "Call them before their orders run out of time.",
      reply: "{quantity, plural, one {# case needs a reply} other {# cases need a reply}}", replyUrgent: "{quantity} marked urgent", replyBody: "The customer wrote last, or nobody has answered yet.",
      review: "{quantity, plural, one {# store is ready for review} other {# stores are ready for review}}", reviewBody: "Each one needs two approvals before it goes live.",
      off: "{quantity, plural, one {# switch is off} other {# switches are off}}", offBody: "Customers cannot use what is turned off.",
    },
    figures: {
      under: "Orders under way", waiting: "Waiting for the restaurant", deliveries: "Deliveries under way", problems: "Open problems",
      late: "{quantity} late", stores: "{quantity, plural, one {in # store} other {in # stores}}", waitingNote: "Not accepted yet", noCourier: "{quantity} without a courier", onTime: "None late", inTime: "None past its deadline",
    },
    stages: { title: "Orders by stage", hint: "Every order that is not finished yet.", none: "No orders are under way." },
    network: { title: "The network", live: "Stores live", review: "Waiting for review", busy: "Stores with orders now", watching: "At their order screen", of: "{part} of {whole}" },
  },
} as const;
