// Public surface of the charts module (built with the dataviz skill; palette validated in light and dark).
export { AreaChart, type AreaChartProps } from "./AreaChart.tsx";
export { ChartTable } from "./ChartTable.tsx";
export { ColumnChart, ReferenceLine, type ColumnChartProps, type ColumnDatum } from "./ColumnChart.tsx";
export { HourlyLine, type HourlyDatum, type HourlyLineProps } from "./HourlyLine.tsx";
export { DotStrip, type DotStripProps } from "./DotStrip.tsx";
export { Meter, type MeterProps, type MeterTone } from "./Meter.tsx";
export { compactTick, linearScale, niceTicks } from "./scale.ts";
export { SegmentedBar, type Segment } from "./SegmentedBar.tsx";
export { Sparkline, type SparklineProps } from "./Sparkline.tsx";
