import json

kn_data = {
  "nav": {
    "dashboard": "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "billsAndPayments": "ಬillotಗಳು ಮತ್ತು ಪಾವತಿಗಳು",
    "meterData": "ಮೀಟರ್ ಡೇಟಾ",
    "alerts": "ಎಚ್ಚರಿಕೆಗಳು",
    "settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "meterManagement": "ಮೀಟರ್ ನಿರ್ವಹಣೆ",
    "userManagement": "ಬಳಕೆದಾರ ನಿರ್ವಹಣೆ",
    "reportsAndAnalytics": "ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ",
    "zoneManagement": "ವಲಯ ನಿರ್ವಹಣೆ",
    "userAndRoleManagement": "ಬಳಕೆದಾರ ಮತ್ತು ಪಾತ್ರ ನಿರ್ವಹಣೆ",
    "auditLogs": "ಆಡಿಟ್ ಲಾಗ್‌ಗಳು"
  },
  "header": {
    "notifications": "ಅಧಿಸೂಚನೆಗಳು",
    "themeLight": "ಲೈಟ್",
    "themeDark": "ಡಾರ್ಕ್",
    "switchTheme": "ಥೀಮ್ ಬದಲಿಸಿ",
    "profile": "ಪ್ರೊಫೈಲ್",
    "settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "logout": "ಲಾಗ್ ಔಟ್"
  },
  "languageSelector": {
    "english": "English",
    "hindi": "हिन्दी",
    "kannada": "ಕನ್ನಡ"
  },
  "common": {
    "save": "ಉಳಿಸಿ",
    "cancel": "ರದ್ದುಮಾಡಿ",
    "search": "ಹುಡುಕಿ",
    "add": "ಸೇರಿಸಿ",
    "edit": "ಸಂಪಾದಿಸಿ",
    "deactivate": "ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ",
    "loading": "ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    "tryAgain": "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    "close": "ಮುಚ್ಚಿ"
  },
  "dashboard": {
    "loading": "ನಿಮ್ಮ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    "subtitle": "ನಿಮ್ಮ ವಿದ್ಯುತ್ ಬಳಕೆಯ ನೋಟ",
    "dataUnavailable": "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಡೇಟಾ ಲಭ್ಯವಿಲ್ಲ",
    "customerOverview": "ಗ್ರಾಹಕ ಅವಲೋಕನ",
    "welcomeBack": "ಮತ್ತೆ ಸ್ವಾಗತ, {{name}}",
    "lastSynced": "ಕನಿಷ್ಠ ಸಂಚ certo",
    "currentConsumption": "ಪ್ರಸ್ತುತ ಬಳಕೆ",
    "thisMonthsBill": "ಈ ತಿಂಗಳ ಬillot",
    "outstandingBalance": "ಬಾಕಿ ಬಾಕಿ",
    "lastPayment": "ಕನಿಷ್ಠ ಪಾವತಿ",
    "notIssued": "ಜಾರಿwalls Neptune",
    "noBillIssued": "ಈ ನಿರ್ದಿಷ್ಟ ಚریس any ಬillot walls).",
    "noPayments": "कोई भुगतान नहीं",
    "paid": "ಪಾವತಿ walls)",
    "paymentDateNotRecorded": "ಪಾವತಿ ದಿನಾಂಕ wall?).",
    "consumption": "ಬಳಕೆ",
    "hourlyAllocation": "ದaina mecanismo · Total:",
    "energyUsedOverTime": "Samayada ateen energy · Total:",
    "loadingConsumption": "ಬಳಕೆ ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    "noConsumptionData": "ಯಾವುದೇ ಬಳಕೆ ಡೇಟಾ ಇಲ್ಲ",
    "noReadingsAvailable": "ಈ ಸಮಯದ ಮಿತಿ For ಯಾವುದೇ ಅದುಗಳಿಲ್ಲ",
    "quickActions": "ವೇಗवान ಕಾರ್ಯಗಳು",
    "commonTasks": "ನಿಮ್ಮ khate ityādi sarvāṇi kāryāḥ",
    "viewBills": "ಬillot ನೋಡಿ",
    "checkLatestBill": "ನಿಮ್ಮ latest ಬillot ಮತ್ತು due date ನ್ನು ಪರಿಶೀಲಿಸಿ",
    "billHistory": "ಬillot ಇತಿಹಾಸ",
    "browsePreviousBills": "ಹಿಂದಿನ ಬillot ಮತ್ತು ಪಾವತಿಗಳನ್ನು ವೀಕ್ಷಿಸಿ",
    "notificationSettings": "ಸೂಚನೆ ಸettelingeಗಳು",
    "manageNotificationPreferences": "ನಿಮ್ಮ notification agirāgaṅgaḷannu nirvahisi",
    "noMeterAssigned": "ಯಾವುದೇ ಮೀಟರ್ assign illada"
  },
  "alerts": {
    "loading": "ಅಲ ertgal mattu notifications galu loading ītiruvudu...",
    "subtitle": "ನಿಮ್ಮ energy service mattu updates baruttiruvudādarinda.",
    "unableToLoad": "Alert galu load āgaluvudu illa",
    "alertInformationUnavailable": "Alert mahiti available illa.",
    "unableToLoadAlertsNotifications": "Alerts mattu notifications load āgaluvudu illa.",
    "title": "Alerts & Notifications",
    "importantUpdates": "nimma electricity service important updates {{name}}.",
    "totalAlerts": "Total Alerts",
    "alertsAccountZone": "nimma account mattu zone alerts",
    "openAlerts": "Open Alerts",
    "awaitingResolution": "waiting gaḷu",
    "criticalAlerts": "Critical Alerts",
    "highPriority": "High priority alerts",
    "unreadNotifications": "Unread notifications",
    "warningAlerts": "{{count}} warning alerts",
    "updatesCentre": "Updates Centre",
    "reviewAlerts": "review alerts mattu account notifications",
    "updateType": "Update type",
    "alertsTab": "Alerts",
    "notificationsTab": "Notifications",
    "new": "new"
  },
  "bills": {
    "loading": "Bills mattu payments galu loading ītiruvudu...",
    "subtitle": "nimma electricity bills mattu payment history galannu nodi.",
    "unableToLoadBills": "Bills load āgaluvudu illa"
  },
  "pages": {
    "dashboard": "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "bills": "ಬillotಗಳು ಮತ್ತು ಪಾವತಿಗಳು",
    "billDetails": "ಬillot ವಿವರಗಳು",
    "meterData": "ಮೀಟರ್ ಡೇಟಾ",
    "payment": "ಪಾವತಿ",
    "paymentResult": "ಪಾವತಿ ಫಲಿತಾಂಶ",
    "alerts": "ಎಚ್ಚರಿಕೆಗಳು",
    "settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "profile": "ಪ್ರೊಫೈಲ್",
    "zoneDashboard": "ವಲಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "zoneMeters": "ಮೀಟರ್ ನಿರ್ವಹಣೆ",
    "zoneUsers": "ಬಳಕೆದಾರ ನಿರ್ವಹಣೆ",
    "zoneReports": "ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ",
    "zoneAlerts": "ಎಚ್ಚರಿಕೆಗಳು",
    "zoneSettings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "enterpriseDashboard": "ಎಂಟರ್‌ಪ್ರೈಸ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "enterpriseZones": "ವಲಯ ನಿರ್ವಹಣೆ",
    "enterpriseMeters": "ಮೀಟರ್ ನಿರ್ವಹಣೆ",
    "enterpriseUsers": "ಬಳಕೆದಾರ ಮತ್ತು ಪಾತ್ರ ನಿರ್ವಹಣೆ",
    "enterpriseReports": "ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ",
    "enterpriseAlerts": "ಎಚ್ಚರಿಕೆಗಳು",
    "enterpriseAuditLogs": "ಆಡಿಟ್ ಲಾಗ್‌ಗಳು",
    "enterpriseSettings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು"
  }
}

with open('src/i18n/locales/kn.json', 'w', encoding='utf-8') as f:
    json.dump(kn_data, f, ensure_ascii=False, indent=2)

print('kn.json written successfully')