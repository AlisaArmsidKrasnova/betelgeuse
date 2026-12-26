---
icon: lucide:PenLine:default
type: database
order: 2
---
```database
{"properties":[{"name":"Status","type":"status","options":[{"name":"Not started","color":"gray"},{"name":"In progress","color":"blue"},{"name":"Done","color":"green"}]},{"name":"Course","type":"select","options":[{"name":"Greek History","color":"red"},{"name":"Latin Prose","color":"yellow"},{"name":"Philosophy","color":"purple"}]},{"name":"Due","type":"date"}],"views":[{"id":"table","name":"Table","type":"table"},{"id":"board","name":"Board","type":"board","groupBy":"Status"},{"id":"calendar","name":"Calendar","type":"calendar","dateProperty":"Due"}]}
```
