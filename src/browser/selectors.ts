export const selectors = {
  auth: {
    loginTrigger: '[data-test-id="menu_container-button-log_in"]', // Nav "Log in" button
    emailLoginButton: 'button:has-text("Log in with email & password")', // Switch from phone to email form
    emailInput: 'input#email',                                    // Email field (id="email", type="email")
    passwordInput: 'input#password',                              // Password field (id="password")
    submitButton: '[role="dialog"] button[type="submit"]',        // Continue/submit (div modal, not <dialog>)
    loggedInIndicator: '[data-test-id="menu_container-button-profile_photo"]',  // Profile button replaces Log in when authenticated
    errorMessage: '',       // Login error text element
  },
  search: {
    // Restaurant search box.
    // Fallback: page.getByPlaceholder(/search/i) → page.getByRole('searchbox')
    searchInput: 'input[placeholder="Search restaurants, cuisines, etc."]',
    // Individual autocomplete result item.
    // Venue-specific results have a div.Suggestion inside [role="option"].
    // This filters out any generic "see all results" option at the top.
    searchResult: '[role="option"]:has(div.Suggestion)',
    // Individual available time-slot button.
    // Real booking buttons have data-testid="reservation-button-rgs://resy/..."
    // Fallback: button elements whose text matches /\d{1,2}:\d{2}\s*(AM|PM)/i
    slotButton: 'button[data-testid^="reservation-button-"]',
  },
  booking: {
    confirmButton: '',      // First confirm/continue button
    finalConfirmButton: '', // Final "Reserve" submit button
    confirmationCode: '',   // Confirmation code shown after booking
    bookingError: '',       // Error message shown if booking fails
  },
  reservations: {
    reservationItem: '',     // Individual reservation card
    restaurantName: '',      // Restaurant name within a card
    reservationDate: '',     // Date within a card
    reservationTime: '',     // Time within a card
    cancelButton: '',        // Cancel button within a card
    confirmCancelButton: '', // Confirm cancellation button
  },
};
