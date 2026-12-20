// The welcome email a family gets the moment they join Strategist.
// Written about "your strategist", not a named person, so it stays right as more tutors join.
const PHONE = "0403 494 383";
const SITE = "https://stepwisetutoring.au";

function welcomeEmail() {
  const subject = "Welcome to Strategist: how it works and what happens next";
  const text = [
    "Hi,",
    "",
    "Thanks for joining ATAR Actuary Strategist. Here's how it works and what happens next.",
    "",
    "WHAT HAPPENS NEXT",
    "1. Within two school days, your strategist from Stepwise Tutoring will email you to arrange a first meeting.",
    "2. First meeting: free, online, about 30 minutes, and not counted as one of your check-ins. It's a chance to get to know each other. Together you'll go through your goal ATAR, your subjects, your upcoming assessments and the courses you want, and set up your plan. Parents and guardians are welcome to join.",
    "3. You'll then agree a regular time for your fortnightly check-ins.",
    "",
    "WHAT'S INCLUDED EACH MONTH",
    "- A 15-minute online check-in every fortnight, with a short written summary sent afterwards.",
    "- Your target marks, course chances and study plan reviewed after each assessment you log in the planner.",
    "- Up to 8 written questions a month, answered within two school days.",
    "- ATAR Actuary Pro, including Ask the Actuary, the AI tutor.",
    "Strategist currently covers Maths, Chemistry and Economics. It's planning and written help, not weekly lessons, which are booked separately.",
    "",
    "HOW TO GET THE MOST FROM IT",
    `- Log each assessment in the planner as soon as you get the mark back: ${SITE}/atar-actuary.html`,
    "- Send questions by email, one problem per question. A photo of your working helps.",
    "- A parent or guardian is copied in on every email, and all contact is by email or online meeting.",
    "",
    "BILLING",
    "Strategist is A$135 a month, charged monthly in advance. It includes Pro, so if you were already paying for Pro, that subscription has been cancelled and any unused part credited to your account. You can cancel any time from Manage on the ATAR Actuary page, and access continues until the end of the month you've paid for. If, within 7 days of joining, we can't find check-in times that work for you or your subjects aren't ones we cover, we'll refund you in full.",
    "",
    "Any questions, just reply to this email.",
    "",
    "Stepwise Tutoring",
    `${PHONE} · stepwisetutoring.au`,
  ].join("\n");
  return { subject, text };
}

module.exports = { welcomeEmail };
