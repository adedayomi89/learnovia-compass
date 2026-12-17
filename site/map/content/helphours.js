/* HELP HOURS. Times are written in YOUR time zone (Lagos). Each student sees them converted to their own local time.
   day: 0 = Sunday ... 6 = Saturday.  time: 24-hour "HH:MM".  mins: length.  course: a course code, or "ALL".
   IMPORTANT: the list below is a SAMPLE. Replace it with your real help hours, then set sample to false. */
window.HELP_HOURS = {
  tz: "Africa/Lagos", tzLabel: "Lagos",
  sample: true,
  sessions: [
    { day: 2, time: "19:00", mins: 60, course: "SCH4U", who: "Mr Segun", label: "Chemistry help hour" },
    { day: 4, time: "19:00", mins: 60, course: "SBI4U", who: "Mr Segun", label: "Biology help hour" },
    { day: 6, time: "10:00", mins: 90, course: "ALL",   who: "Learnovia team", label: "Open help, any course" }
  ]
};
