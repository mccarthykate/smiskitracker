# Checks the app's server logic without a browser.
# Run from the project root:  Rscript tests/test_server.R

library(shiny)

check <- function(ok, what) {
  if (!isTRUE(ok)) stop("FAILED: ", what, call. = FALSE)
  cat("ok -", what, "\n")
}

testServer("app", {
  # Saved collection from the browser (unknown ids are ignored)
  session$setInputs(saved_state = list(data = list(
    `series-1--sitting` = list(have = TRUE, date = "2025-05-01"),
    `bogus--id` = list(have = TRUE)
  )))
  check(sum(state()$have) == 1 && state()$date[["series-1--sitting"]] == "2025-05-01",
        "loads the browser's saved collection")

  session$setInputs(toggle = list(id = "bed-series--sleepy", have = TRUE, date = "2026-11-11"))
  check(sum(state()$have) == 2, "ticking a figure")
  session$setInputs(date_change = list(id = "bed-series--sleepy", date = "2026-01-02"))
  check(state()$date[["bed-series--sleepy"]] == "2026-01-02", "changing a date")

  # Backup and restore
  ex <- read.csv(output$export)
  check(nrow(ex) == 166 && sum(ex$have) == 2, "backup file has every figure")
  ex$have[ex$collection == "Yoga Series"] <- TRUE
  tmp <- tempfile(fileext = ".csv")
  write.csv(ex, tmp, row.names = FALSE)
  session$setInputs(import = data.frame(name = "b.csv", size = 1, type = "text/csv", datapath = tmp))
  check(sum(state()$have) == 9 && state()$date[["bed-series--sleepy"]] == "2026-01-02",
        "restoring a backup")

  # A collection arriving from the signed-in account replaces what's shown
  before <- redraw()
  session$setInputs(cloud_state = list(n = 1, data = list(
    `work-series--lucky-cat` = list(have = TRUE, date = "2024-12-25")
  )))
  check(sum(state()$have) == 1 && state()$have[["work-series--lucky-cat"]],
        "account copy replaces the collection")
  check(redraw() == before + 1, "account copy redraws the grid")
  session$setInputs(cloud_state = list(n = 2, data = list(
    `work-series--lucky-cat` = list(have = TRUE, date = "2024-12-25")
  )))
  check(redraw() == before + 1, "an unchanged account copy doesn't redraw")
  session$setInputs(cloud_state = list(n = 3, data = list()))
  check(sum(state()$have) == 0, "signing out empties the checklist")

  session$setInputs(toggle = list(id = "series-2--kneeling", have = TRUE, date = "2026-12-10"))
  session$setInputs(clear = 1, clear_confirm = 1)
  check(sum(state()$have) == 0, "clearing everything")
})

# The account copy can arrive before the browser's own copy
testServer("app", {
  session$setInputs(cloud_state = list(n = 1, data = list(
    `series-3--bridge` = list(have = TRUE, date = "2025-01-01")
  )))
  session$setInputs(saved_state = list(data = list()))
  check(state()$have[["series-3--bridge"]] && loaded(),
        "account copy wins when it arrives first")
})

cat("All server tests passed\n")
