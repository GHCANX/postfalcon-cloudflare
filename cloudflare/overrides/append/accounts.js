// Worker-only: what the Google Business Profile connect flow reports back. Appended by
// scripts/build-ui.mjs.
{
  const messages = {
    google_business_no_locations:
      'No Google Business Profile location that can take posts was found. The location must be verified, and you must own or manage it.',
    google_business_access:
      "Google refused access to your Business Profile. Usually Google hasn't approved this server's Cloud project for the Business Profile APIs yet, or they aren't enabled in it.",
    google_business_more_locations: 'Connected the first 10 locations. Connecting more than 10 is not supported yet.',
  };
  const message = messages[new URLSearchParams(location.search).get('error')];
  if (message) {
    showToast(message, 'error');
    history.replaceState(null, '', location.pathname);
  }
}
