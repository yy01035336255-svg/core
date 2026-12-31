(function () {
      var ISOLATED = "core.yy01035336255.workers.dev";
      if (location.hostname !== ISOLATED) {
        location.replace("https://" + ISOLATED + "/academy-admin/" + location.search + location.hash);
      }
    })();
