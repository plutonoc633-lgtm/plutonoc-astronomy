(() => {
  try {
    const pending = JSON.parse(sessionStorage.getItem('plutonoc.navigation.v1') || 'null');
    if (pending && Date.now() - pending.at < 10000) {
      document.documentElement.classList.add('page-arriving');
      window.plutonoCPageArrival = pending;
    }
    sessionStorage.removeItem('plutonoc.navigation.v1');
    const url = new URL(location.href), category = url.searchParams.get('category');
    if (['deepsky','sunmoon','planet','nightscape','earth'].includes(category)) {
      url.searchParams.delete('category');
      history.replaceState({...history.state, category}, '', url);
    }
  } catch {}
})();
