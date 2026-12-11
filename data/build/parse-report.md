# Parse report

Source: UW Open Data API v3, terms 1269, 1265, 1261, fetched 2026-12-07T19:26:41.160Z

- Courses named in the plans with requisites: 190; parsed fully: 189 (99.5%)
- All courses in the snapshot with requisites: 361; parsed fully: 354 (98.1%)

Anything listed below keeps its raw text in the app's side panel.

## Not fully parsed

### ACTSC 231 (named in a plan)

- Unread: `MATH 137 or 147 and (STAT 220 with a grade of at least 70% or a corequisite of STAT 230 or 240)`
- Parsed as: “MATH 137 or 147 and (STAT 220 with a grade of at least 70% or a corequisite of STAT 230 or 240)” and Level at least 2A and Not open to students who have received credit for ACTSC 232 and antireq ACTSC 221

### ACTSC 291

- Unread: `(Accounting & Financial Mgmt., Biotechnology/CPA, Computing & Financial Mgmt., Mathematics/CPA, Science & Financial Mgmt) or Sustainability & Financial Mgmt`
- Parsed as: one of CFM 101, AFM 127, ACTSC 127 and “(Accounting & Financial Mgmt., Biotechnology/CPA, Computing & Financial Mgmt., Mathematics/CPA, Science & Financial Mgmt) or Sustainability & Financial Mgmt” and students and antireq AFM 273, ACTSC 372, ECON 371

### AFM 272

- Unread: `(Accounting & Financial Mgmt., Biotechnology/CPA, Computing & Financial Mgmt., Mathematics/CPA, Science & Financial Mgmt) or Sustainability & Financial Mgmt`
- Parsed as: one of CFM 101, AFM 127, ACTSC 127 and “(Accounting & Financial Mgmt., Biotechnology/CPA, Computing & Financial Mgmt., Mathematics/CPA, Science & Financial Mgmt) or Sustainability & Financial Mgmt” and students and antireq AFM 273, ACTSC 372, ECON 371

### CHEM 262

- Unread: `CHEM 262L (for Chemical Engineering students only)`
- Parsed as: one of BME 186, CHE 102, NE 121 and Engineering students only and “CHEM 262L (for Chemical Engineering students only)” and antireq CHEM 264, CHEM 266, NE 122, NE 222

### CO 365

- Unread: `One of Math 138, 148 or Math 128 with a minimum grade of 70%`
- Parsed as: one of CS 116, CS 136, CS 146 and (CO 250 or CO 255) and “One of Math 138, 148 or Math 128 with a minimum grade of 70%” and (MATH 235 or MATH 245)

### ECON 221

- Unread: `ECON 211 or Science and Business or Biotech/Chartered Professional Accountancy students`
- Parsed as: one of ECON 100, COMM 103, ECON 101, ECON 120W and “ECON 211 or Science and Business or Biotech/Chartered Professional Accountancy students” and Not open to students in the Faculty of Mathematics

### KIN 121

- Unread: `KIN 121L (for Kinesiology Majors only)`
- Parsed as: PHYS 111 and one of KIN 120, MATH 124, MATH 127 and “KIN 121L (for Kinesiology Majors only)”

## Build warnings

- 11 courses have no Calendar unit value; the app assumes 0.5 (0.25 for labs)
- bcs--digital-hardware: CS 350 and its prerequisite ECE 222 are both in 3A
- bcs--digital-hardware: plan requires MTE 120, but the Calendar restricts it: Level at least 1B Mechatronics Engineering
- bcs--digital-hardware: plan requires ECE 423, but the Calendar restricts it: Level at least 4A BASc/BSE
- bmath--digital-hardware: CS 350 and its prerequisite ECE 222 are both in 3A
- bmath--digital-hardware: plan requires MTE 120, but the Calendar restricts it: Level at least 1B Mechatronics Engineering
- bmath--digital-hardware: plan requires ECE 423, but the Calendar restricts it: Level at least 4A BASc/BSE
