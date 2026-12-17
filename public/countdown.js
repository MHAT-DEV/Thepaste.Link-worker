(function () {
	var root = document.querySelector('[data-countdown-root]');
	if (!root) return;

	var continueUrl = root.getAttribute('data-continue-url');
	if (!continueUrl || continueUrl.charAt(0) !== '/') return;

	var initial = Number(root.getAttribute('data-seconds'));
	var remaining = Number.isFinite(initial) && initial >= 0 ? Math.floor(initial) : 5;
	var secondNodes = document.querySelectorAll('[data-countdown-seconds]');
	var continueLink = document.querySelector('[data-continue-link]');
	var navigating = false;
	var timer = null;

	function render() {
		for (var index = 0; index < secondNodes.length; index += 1) {
			secondNodes[index].textContent = String(remaining);
		}
	}

	function go() {
		if (navigating) return;
		navigating = true;
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
		window.location.assign(continueUrl);
	}

	if (continueLink) {
		continueLink.addEventListener('click', function (event) {
			if (navigating) {
				event.preventDefault();
				return;
			}
			navigating = true;
			if (timer !== null) {
				clearInterval(timer);
				timer = null;
			}
		});
	}

	render();
	if (remaining <= 0) {
		go();
		return;
	}

	timer = window.setInterval(function () {
		remaining -= 1;
		if (remaining <= 0) {
			remaining = 0;
			render();
			go();
			return;
		}
		render();
	}, 1000);

	window.addEventListener('pagehide', function () {
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
	});
})();
