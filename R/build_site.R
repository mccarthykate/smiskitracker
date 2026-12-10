# Build the published website into site/ (GitHub Actions runs this on every
# push; run it yourself to preview the published version locally).
#
#   Rscript R/build_site.R
#   httpuv::runStaticServer("site")   # then open the address it prints

unlink("site", recursive = TRUE)

# 1. The Shiny app, converted to run in the browser
shinylive::export("app", "site")

# 2. Pictures, served next to the app as img/ (the app links to ../img/)
#    rather than bundled into it, so the first load stays fast
dir.create("site/img")
file.copy(list.files("images", full.names = TRUE), "site/img")

# 3. Sign-in: Firebase runs in the top-level page, not in the app's frame
#    (see the note at the top of app/www/cloud.js), so add it there
file.copy(c("app/www/firebase-config.js", "app/www/cloud.js"), "site", overwrite = TRUE)
index <- readLines("site/index.html", warn = FALSE)
head_end <- grep("</head>", index, fixed = TRUE)[1]
stopifnot("site/index.html has no </head>" = !is.na(head_end))
index[head_end] <- sub(
  "</head>",
  '<script src="firebase-config.js"></script><script src="cloud.js"></script></head>',
  index[head_end], fixed = TRUE
)
writeLines(index, "site/index.html")

message("Built site/ with ", length(list.files("site/img")), " pictures")
