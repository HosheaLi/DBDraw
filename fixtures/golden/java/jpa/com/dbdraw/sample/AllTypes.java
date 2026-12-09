package com.dbdraw.sample;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.Year;

/**
 * 全类型覆盖
 */
@Entity
@Table(name = "all_types")
public class AllTypes {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id", nullable = false)
    private Long id;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    @Column(name = "boolean_col", nullable = false)
    private Boolean booleanCol;

    public Boolean getBooleanCol() {
        return booleanCol;
    }

    public void setBooleanCol(Boolean booleanCol) {
        this.booleanCol = booleanCol;
    }

    @Column(name = "tinyint_col", nullable = false)
    private Integer tinyintCol;

    public Integer getTinyintCol() {
        return tinyintCol;
    }

    public void setTinyintCol(Integer tinyintCol) {
        this.tinyintCol = tinyintCol;
    }

    @Column(name = "smallint_col", nullable = true)
    private Integer smallintCol;

    public Integer getSmallintCol() {
        return smallintCol;
    }

    public void setSmallintCol(Integer smallintCol) {
        this.smallintCol = smallintCol;
    }

    @Column(name = "mediumint_col", nullable = true)
    private Integer mediumintCol;

    public Integer getMediumintCol() {
        return mediumintCol;
    }

    public void setMediumintCol(Integer mediumintCol) {
        this.mediumintCol = mediumintCol;
    }

    @Column(name = "int_col", nullable = true)
    private Integer intCol;

    public Integer getIntCol() {
        return intCol;
    }

    public void setIntCol(Integer intCol) {
        this.intCol = intCol;
    }

    @Column(name = "bigint_col", nullable = true)
    private BigInteger bigintCol;

    public BigInteger getBigintCol() {
        return bigintCol;
    }

    public void setBigintCol(BigInteger bigintCol) {
        this.bigintCol = bigintCol;
    }

    @Column(name = "decimal_col", nullable = false, precision = 12, scale = 2)
    private BigDecimal decimalCol;

    public BigDecimal getDecimalCol() {
        return decimalCol;
    }

    public void setDecimalCol(BigDecimal decimalCol) {
        this.decimalCol = decimalCol;
    }

    @Column(name = "float_col", nullable = true)
    private Float floatCol;

    public Float getFloatCol() {
        return floatCol;
    }

    public void setFloatCol(Float floatCol) {
        this.floatCol = floatCol;
    }

    @Column(name = "double_col", nullable = true)
    private Double doubleCol;

    public Double getDoubleCol() {
        return doubleCol;
    }

    public void setDoubleCol(Double doubleCol) {
        this.doubleCol = doubleCol;
    }

    @Column(name = "bit1_col", nullable = true)
    private Boolean bit1Col;

    public Boolean getBit1Col() {
        return bit1Col;
    }

    public void setBit1Col(Boolean bit1Col) {
        this.bit1Col = bit1Col;
    }

    @Column(name = "bit8_col", nullable = true)
    private byte[] bit8Col;

    public byte[] getBit8Col() {
        return bit8Col;
    }

    public void setBit8Col(byte[] bit8Col) {
        this.bit8Col = bit8Col;
    }

    @Column(name = "char_col", nullable = true, length = 10)
    private String charCol;

    public String getCharCol() {
        return charCol;
    }

    public void setCharCol(String charCol) {
        this.charCol = charCol;
    }

    @Column(name = "varchar_col", nullable = false, length = 255)
    private String varcharCol;

    public String getVarcharCol() {
        return varcharCol;
    }

    public void setVarcharCol(String varcharCol) {
        this.varcharCol = varcharCol;
    }

    @Column(name = "binary_col", nullable = true, length = 16)
    private byte[] binaryCol;

    public byte[] getBinaryCol() {
        return binaryCol;
    }

    public void setBinaryCol(byte[] binaryCol) {
        this.binaryCol = binaryCol;
    }

    @Column(name = "varbinary_col", nullable = true, length = 64)
    private byte[] varbinaryCol;

    public byte[] getVarbinaryCol() {
        return varbinaryCol;
    }

    public void setVarbinaryCol(byte[] varbinaryCol) {
        this.varbinaryCol = varbinaryCol;
    }

    @Column(name = "tinytext_col", nullable = true, columnDefinition = "TINYTEXT")
    private String tinytextCol;

    public String getTinytextCol() {
        return tinytextCol;
    }

    public void setTinytextCol(String tinytextCol) {
        this.tinytextCol = tinytextCol;
    }

    @Column(name = "text_col", nullable = true, columnDefinition = "TEXT")
    private String textCol;

    public String getTextCol() {
        return textCol;
    }

    public void setTextCol(String textCol) {
        this.textCol = textCol;
    }

    @Column(name = "mediumtext_col", nullable = true, columnDefinition = "MEDIUMTEXT")
    private String mediumtextCol;

    public String getMediumtextCol() {
        return mediumtextCol;
    }

    public void setMediumtextCol(String mediumtextCol) {
        this.mediumtextCol = mediumtextCol;
    }

    @Column(name = "longtext_col", nullable = true, columnDefinition = "LONGTEXT")
    private String longtextCol;

    public String getLongtextCol() {
        return longtextCol;
    }

    public void setLongtextCol(String longtextCol) {
        this.longtextCol = longtextCol;
    }

    @Lob
    @Column(name = "tinyblob_col", nullable = true)
    private byte[] tinyblobCol;

    public byte[] getTinyblobCol() {
        return tinyblobCol;
    }

    public void setTinyblobCol(byte[] tinyblobCol) {
        this.tinyblobCol = tinyblobCol;
    }

    @Lob
    @Column(name = "blob_col", nullable = true)
    private byte[] blobCol;

    public byte[] getBlobCol() {
        return blobCol;
    }

    public void setBlobCol(byte[] blobCol) {
        this.blobCol = blobCol;
    }

    @Lob
    @Column(name = "mediumblob_col", nullable = true)
    private byte[] mediumblobCol;

    public byte[] getMediumblobCol() {
        return mediumblobCol;
    }

    public void setMediumblobCol(byte[] mediumblobCol) {
        this.mediumblobCol = mediumblobCol;
    }

    @Lob
    @Column(name = "longblob_col", nullable = true)
    private byte[] longblobCol;

    public byte[] getLongblobCol() {
        return longblobCol;
    }

    public void setLongblobCol(byte[] longblobCol) {
        this.longblobCol = longblobCol;
    }

    @Column(name = "date_col", nullable = true)
    private LocalDate dateCol;

    public LocalDate getDateCol() {
        return dateCol;
    }

    public void setDateCol(LocalDate dateCol) {
        this.dateCol = dateCol;
    }

    @Column(name = "datetime_col", nullable = true)
    private LocalDateTime datetimeCol;

    public LocalDateTime getDatetimeCol() {
        return datetimeCol;
    }

    public void setDatetimeCol(LocalDateTime datetimeCol) {
        this.datetimeCol = datetimeCol;
    }

    @Column(name = "timestamp_col", nullable = true)
    private LocalDateTime timestampCol;

    public LocalDateTime getTimestampCol() {
        return timestampCol;
    }

    public void setTimestampCol(LocalDateTime timestampCol) {
        this.timestampCol = timestampCol;
    }

    @Column(name = "time_col", nullable = true)
    private LocalTime timeCol;

    public LocalTime getTimeCol() {
        return timeCol;
    }

    public void setTimeCol(LocalTime timeCol) {
        this.timeCol = timeCol;
    }

    @Column(name = "year_col", nullable = true)
    private Year yearCol;

    public Year getYearCol() {
        return yearCol;
    }

    public void setYearCol(Year yearCol) {
        this.yearCol = yearCol;
    }

    @Column(name = "enum_col", nullable = false, columnDefinition = "ENUM('pending','done')")
    private String enumCol;

    public String getEnumCol() {
        return enumCol;
    }

    public void setEnumCol(String enumCol) {
        this.enumCol = enumCol;
    }

    @Column(name = "set_col", nullable = true, columnDefinition = "SET('a','b')")
    private String setCol;

    public String getSetCol() {
        return setCol;
    }

    public void setSetCol(String setCol) {
        this.setCol = setCol;
    }

    @Column(name = "json_col", nullable = true, columnDefinition = "JSON")
    private String jsonCol;

    public String getJsonCol() {
        return jsonCol;
    }

    public void setJsonCol(String jsonCol) {
        this.jsonCol = jsonCol;
    }

    @Column(name = "geometry_col", nullable = false, columnDefinition = "GEOMETRY")
    private byte[] geometryCol;

    public byte[] getGeometryCol() {
        return geometryCol;
    }

    public void setGeometryCol(byte[] geometryCol) {
        this.geometryCol = geometryCol;
    }
}
