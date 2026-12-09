package com.dbdraw.sample;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.Year;

/**
 * 全类型覆盖
 */
public class AllTypes {
    private Long id;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    private Boolean booleanCol;

    public Boolean getBooleanCol() {
        return booleanCol;
    }

    public void setBooleanCol(Boolean booleanCol) {
        this.booleanCol = booleanCol;
    }

    private Integer tinyintCol;

    public Integer getTinyintCol() {
        return tinyintCol;
    }

    public void setTinyintCol(Integer tinyintCol) {
        this.tinyintCol = tinyintCol;
    }

    private Integer smallintCol;

    public Integer getSmallintCol() {
        return smallintCol;
    }

    public void setSmallintCol(Integer smallintCol) {
        this.smallintCol = smallintCol;
    }

    private Integer mediumintCol;

    public Integer getMediumintCol() {
        return mediumintCol;
    }

    public void setMediumintCol(Integer mediumintCol) {
        this.mediumintCol = mediumintCol;
    }

    private Integer intCol;

    public Integer getIntCol() {
        return intCol;
    }

    public void setIntCol(Integer intCol) {
        this.intCol = intCol;
    }

    private BigInteger bigintCol;

    public BigInteger getBigintCol() {
        return bigintCol;
    }

    public void setBigintCol(BigInteger bigintCol) {
        this.bigintCol = bigintCol;
    }

    private BigDecimal decimalCol;

    public BigDecimal getDecimalCol() {
        return decimalCol;
    }

    public void setDecimalCol(BigDecimal decimalCol) {
        this.decimalCol = decimalCol;
    }

    private Float floatCol;

    public Float getFloatCol() {
        return floatCol;
    }

    public void setFloatCol(Float floatCol) {
        this.floatCol = floatCol;
    }

    private Double doubleCol;

    public Double getDoubleCol() {
        return doubleCol;
    }

    public void setDoubleCol(Double doubleCol) {
        this.doubleCol = doubleCol;
    }

    private Boolean bit1Col;

    public Boolean getBit1Col() {
        return bit1Col;
    }

    public void setBit1Col(Boolean bit1Col) {
        this.bit1Col = bit1Col;
    }

    private byte[] bit8Col;

    public byte[] getBit8Col() {
        return bit8Col;
    }

    public void setBit8Col(byte[] bit8Col) {
        this.bit8Col = bit8Col;
    }

    private String charCol;

    public String getCharCol() {
        return charCol;
    }

    public void setCharCol(String charCol) {
        this.charCol = charCol;
    }

    private String varcharCol;

    public String getVarcharCol() {
        return varcharCol;
    }

    public void setVarcharCol(String varcharCol) {
        this.varcharCol = varcharCol;
    }

    private byte[] binaryCol;

    public byte[] getBinaryCol() {
        return binaryCol;
    }

    public void setBinaryCol(byte[] binaryCol) {
        this.binaryCol = binaryCol;
    }

    private byte[] varbinaryCol;

    public byte[] getVarbinaryCol() {
        return varbinaryCol;
    }

    public void setVarbinaryCol(byte[] varbinaryCol) {
        this.varbinaryCol = varbinaryCol;
    }

    private String tinytextCol;

    public String getTinytextCol() {
        return tinytextCol;
    }

    public void setTinytextCol(String tinytextCol) {
        this.tinytextCol = tinytextCol;
    }

    private String textCol;

    public String getTextCol() {
        return textCol;
    }

    public void setTextCol(String textCol) {
        this.textCol = textCol;
    }

    private String mediumtextCol;

    public String getMediumtextCol() {
        return mediumtextCol;
    }

    public void setMediumtextCol(String mediumtextCol) {
        this.mediumtextCol = mediumtextCol;
    }

    private String longtextCol;

    public String getLongtextCol() {
        return longtextCol;
    }

    public void setLongtextCol(String longtextCol) {
        this.longtextCol = longtextCol;
    }

    private byte[] tinyblobCol;

    public byte[] getTinyblobCol() {
        return tinyblobCol;
    }

    public void setTinyblobCol(byte[] tinyblobCol) {
        this.tinyblobCol = tinyblobCol;
    }

    private byte[] blobCol;

    public byte[] getBlobCol() {
        return blobCol;
    }

    public void setBlobCol(byte[] blobCol) {
        this.blobCol = blobCol;
    }

    private byte[] mediumblobCol;

    public byte[] getMediumblobCol() {
        return mediumblobCol;
    }

    public void setMediumblobCol(byte[] mediumblobCol) {
        this.mediumblobCol = mediumblobCol;
    }

    private byte[] longblobCol;

    public byte[] getLongblobCol() {
        return longblobCol;
    }

    public void setLongblobCol(byte[] longblobCol) {
        this.longblobCol = longblobCol;
    }

    private LocalDate dateCol;

    public LocalDate getDateCol() {
        return dateCol;
    }

    public void setDateCol(LocalDate dateCol) {
        this.dateCol = dateCol;
    }

    private LocalDateTime datetimeCol;

    public LocalDateTime getDatetimeCol() {
        return datetimeCol;
    }

    public void setDatetimeCol(LocalDateTime datetimeCol) {
        this.datetimeCol = datetimeCol;
    }

    private LocalDateTime timestampCol;

    public LocalDateTime getTimestampCol() {
        return timestampCol;
    }

    public void setTimestampCol(LocalDateTime timestampCol) {
        this.timestampCol = timestampCol;
    }

    private LocalTime timeCol;

    public LocalTime getTimeCol() {
        return timeCol;
    }

    public void setTimeCol(LocalTime timeCol) {
        this.timeCol = timeCol;
    }

    private Year yearCol;

    public Year getYearCol() {
        return yearCol;
    }

    public void setYearCol(Year yearCol) {
        this.yearCol = yearCol;
    }

    private String enumCol;

    public String getEnumCol() {
        return enumCol;
    }

    public void setEnumCol(String enumCol) {
        this.enumCol = enumCol;
    }

    private String setCol;

    public String getSetCol() {
        return setCol;
    }

    public void setSetCol(String setCol) {
        this.setCol = setCol;
    }

    private String jsonCol;

    public String getJsonCol() {
        return jsonCol;
    }

    public void setJsonCol(String jsonCol) {
        this.jsonCol = jsonCol;
    }

    private byte[] geometryCol;

    public byte[] getGeometryCol() {
        return geometryCol;
    }

    public void setGeometryCol(byte[] geometryCol) {
        this.geometryCol = geometryCol;
    }
}
